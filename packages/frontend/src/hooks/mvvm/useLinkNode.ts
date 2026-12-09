/**
 * useLinkNode — #1218 MVVM ViewModel
 *
 * LinkNode 컴포넌트의 비즈니스 로직:
 * - isEditing / url / preview / isLoadingPreview 상태
 * - colorClass / domain / faviconUrl 파생
 * - url 동기화 (useEffect)
 * - 링크 미리보기 API 호출 (fetchPreview, useEffect)
 * - handleDoubleClick / handleDoubleTap / handleBlur / handleKeyDown / handleOpenUrl
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { CanvasNodeData } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { linkPreviewApi, type LinkPreviewResult } from '@/lib/api/canvas';
import { getNodeColorClass } from '@/lib/node-colors';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

// ── Helpers ───────────────────────────────────────────────────────────────────

function getDomain(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function getFaviconUrl(url?: string): string {
  if (!url) return '';
  try {
    const { hostname } = new URL(url);
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=32`;
  } catch {
    return '';
  }
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface UseLinkNodeResult {
  isEditing: boolean;
  url: string;
  setUrl: (value: string) => void;
  preview: LinkPreviewResult | null;
  isLoadingPreview: boolean;
  colorClass: string;
  domain: string;
  faviconUrl: string;
  handleDoubleClick: () => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  handleOpenUrl: (e: MouseEvent) => void;
}

export function useLinkNode(
  id: string,
  data: CanvasNodeData,
): UseLinkNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const [url, setUrl] = useState(data.url ?? '');
  const [preview, setPreview] = useState<LinkPreviewResult | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const { updateNode } = useCanvasActions();

  const colorClass = useMemo(
    () => getNodeColorClass(data.color, 'border-[var(--color-border)] bg-[var(--color-surface)]'),
    [data.color],
  );

  const domain = useMemo(() => getDomain(data.url), [data.url]);
  const faviconUrl = useMemo(() => getFaviconUrl(data.url), [data.url]);

  useEffect(() => {
    setUrl(data.url ?? '');
  }, [data.url]);

  // Fetch link preview via BE proxy (LINK-PREVIEW-001)
  const fetchPreview = useCallback(async () => {
    if (!data.url) return;
    setIsLoadingPreview(true);
    try {
      const result = await linkPreviewApi.fetch(data.url);
      setPreview(result);
    } catch {
      // Fallback: show favicon-only preview on API failure
      setPreview({ url: data.url });
    } finally {
      setIsLoadingPreview(false);
    }
  }, [data.url]);

  useEffect(() => {
    if (data.url) {
      fetchPreview();
    }
  }, [data.url, fetchPreview]);

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) setIsEditing(true);
  }, [data.locked]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (url !== data.url) {
      updateNode(id, { data: { ...data, url } });
    }
  }, [id, data, url, updateNode]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setUrl(data.url ?? '');
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleBlur();
      }
      e.stopPropagation();
    },
    [data.url, handleBlur],
  );

  const handleOpenUrl = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      if (data.url) {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
    },
    [data.url],
  );

  return {
    isEditing,
    url,
    setUrl,
    preview,
    isLoadingPreview,
    colorClass,
    domain,
    faviconUrl,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    handleOpenUrl,
  };
}
