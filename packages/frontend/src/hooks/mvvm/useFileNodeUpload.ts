/**
 * useFileNodeUpload — FileNode upload logic + presigned URL resolution
 *
 * Extracted from FileNodeUpload.tsx (#1219)
 * Re-exports useResolvedFileUrl and useFileUpload for backwards compatibility.
 */

import { useState, useEffect, useRef, useCallback, type RefObject, type ChangeEvent } from 'react';

import { uploadFile, resolveStorageUrl } from '@/lib/api/file';
import { useCanvasStore } from '@/store/canvasStore';
import { loggers } from '@/lib/logger';
import { isDirectUrl, extractStorageKeyFromLegacyUrl } from '@/components/canvas/nodes/FileNodeUtils';
import type { CanvasNode } from '@/types';

// ──────────────────────────────────────────────────────────────────────────────
// #896: storageKey → presigned URL 해석 훅
// ──────────────────────────────────────────────────────────────────────────────

/** Module-level cache: storageKey → { url, expiresAt } (5분 TTL) */
const STORAGE_URL_CACHE = new Map<string, { url: string; expiresAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
/** #1055: 캐시 최대 항목 수 — 초과 시 만료 항목 먼저, 그 다음 가장 오래된 항목 삭제 */
const CACHE_MAX_SIZE = 200;

/** #1055: 만료 항목 제거 후 여전히 MAX_SIZE 초과 시 가장 오래된 첫 항목 삭제 */
function evictCache() {
  const now = Date.now();
  for (const [key, entry] of STORAGE_URL_CACHE) {
    if (entry.expiresAt <= now) STORAGE_URL_CACHE.delete(key);
  }
  while (STORAGE_URL_CACHE.size >= CACHE_MAX_SIZE) {
    const oldest = STORAGE_URL_CACHE.keys().next().value;
    if (oldest !== undefined) STORAGE_URL_CACHE.delete(oldest);
  }
}

export function useResolvedFileUrl(fileValue: string | undefined): string | undefined {
  const [resolvedUrl, setResolvedUrl] = useState<string | undefined>(() => {
    if (!fileValue) return undefined;
    if (isDirectUrl(fileValue)) return fileValue;
    const key = extractStorageKeyFromLegacyUrl(fileValue) || fileValue;
    const cached = STORAGE_URL_CACHE.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    return undefined;
  });

  useEffect(() => {
    if (!fileValue) { setResolvedUrl(undefined); return; }
    if (isDirectUrl(fileValue)) { setResolvedUrl(fileValue); return; }

    const key = extractStorageKeyFromLegacyUrl(fileValue) || fileValue;

    const cached = STORAGE_URL_CACHE.get(key);
    if (cached && cached.expiresAt > Date.now()) { setResolvedUrl(cached.url); return; }

    let cancelled = false;
    resolveStorageUrl(key)
      .then((url) => {
        if (cancelled) return;
        if (STORAGE_URL_CACHE.size >= CACHE_MAX_SIZE) evictCache();
        STORAGE_URL_CACHE.set(key, { url, expiresAt: Date.now() + CACHE_TTL_MS });
        setResolvedUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedUrl(fileValue);
      });
    return () => { cancelled = true; };
  }, [fileValue]);

  return resolvedUrl;
}

// ──────────────────────────────────────────────────────────────────────────────
// 파일 업로드 로직 훅
// ──────────────────────────────────────────────────────────────────────────────

export interface UseFileUploadOptions {
  nodeId: string;
  nodeData: CanvasNode['data'];
}

export interface UseFileUploadReturn {
  isUploading: boolean;
  uploadProgress: number;
  fileInputRef: RefObject<HTMLInputElement | null>;
  handleFileChange: (e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  triggerFileSelect: (e: React.MouseEvent | React.TouchEvent) => void;
}

export function useFileUpload({ nodeId, nodeData }: UseFileUploadOptions): UseFileUploadReturn {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const updateNode = useCanvasStore((state) => state.updateNode);

  const canvasId = useCanvasStore(() => {
    const match = window.location.pathname.match(/\/canvas\/([^/]+)/);
    return match?.[1] ?? '';
  });

  const triggerFileSelect = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      e.stopPropagation();
      if (nodeData.locked || isUploading) return;
      fileInputRef.current?.click();
    },
    [nodeData.locked, isUploading]
  );

  const handleFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      e.target.value = '';
      setIsUploading(true);
      setUploadProgress(0);

      try {
        const result = await uploadFile(file, {
          canvasId: canvasId || undefined,
          onProgress: setUploadProgress,
        });

        const fileKey = result.file.storageKey || result.url || result.file.filename;
        updateNode(nodeId, {
          data: {
            ...nodeData,
            file: fileKey,
            label: result.file.originalName,
          },
        });
      } catch (err) {
        loggers.canvas.error('FileNode upload failed:', err);
      } finally {
        setIsUploading(false);
        setUploadProgress(0);
      }
    },
    [nodeId, nodeData, canvasId, updateNode]
  );

  return {
    isUploading,
    uploadProgress,
    fileInputRef,
    handleFileChange,
    triggerFileSelect,
  };
}
