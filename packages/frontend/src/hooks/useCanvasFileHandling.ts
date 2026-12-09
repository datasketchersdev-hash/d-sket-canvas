import { useCallback, useRef, useState, useEffect, type DragEvent } from 'react';
import type { CanvasNodeType, CanvasNode } from '@/types';
import type { DefaultNodeConfig } from '@/contexts/NodeTypesContext';
import { uploadFile } from '@/lib/api/file';
import { loggers } from '@/lib/logger';

const log = loggers.editor;

interface UploadToastState {
  status: 'uploading' | 'complete' | 'error';
  current: number;
  total: number;
  progress: number;
  error?: string;
  /** #1047: Number of failed files available for retry */
  failedCount?: number;
}

export interface UseCanvasFileHandlingReturn {
  isDraggingFile: boolean;
  uploadToast: UploadToastState | null;
  /** #1047: Retry failed uploads from the last batch */
  retryFailedUploads: () => Promise<void>;
  onDragOver: (event: DragEvent) => void;
  onDragLeave: (event: DragEvent) => void;
  onDrop: (
    event: DragEvent,
    screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number },
    handleAddNode: (type: CanvasNodeType, position?: { x: number; y: number }) => void,
  ) => Promise<void>;
}

export function useCanvasFileHandling(
  canvasId: string | undefined,
  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string,
  /** #917: 직접 import 대신 props로 주입 */
  defaultNodeConfig: DefaultNodeConfig,
): UseCanvasFileHandlingReturn {
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadToast, setUploadToast] = useState<UploadToastState | null>(null);
  const uploadToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // #1047: Track failed files for retry
  const failedFilesRef = useRef<{ file: File; position: { x: number; y: number } }[]>([]);

  // #653: clear pending toast timer on unmount to prevent setState on unmounted component
  useEffect(() => {
    return () => {
      if (uploadToastTimeoutRef.current) {
        clearTimeout(uploadToastTimeoutRef.current);
      }
    };
  }, []);

  // Handle single file upload and create node
  const handleFileUpload = useCallback(
    async (file: File, position: { x: number; y: number }) => {
      if (!canvasId) return;

      const result = await uploadFile(file, { canvasId });

      // 파일 타입별 노드 크기 결정
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      const isAudio = file.type.startsWith('audio/');

      let width: number;
      let height: number;

      if (isImage) {
        width = result.file.width ? Math.min(result.file.width, 400) : 300;
        height = result.file.height
          ? Math.round(
              Math.min(result.file.width ?? result.file.height, 400) *
                (result.file.height / (result.file.width ?? result.file.height)),
            )
          : 240;
      } else if (isVideo) {
        width = 400;
        height = 225;
      } else if (isAudio) {
        width = 300;
        height = 100;
      } else {
        width = 200;
        height = 160;
      }

      const config = defaultNodeConfig['file'];
      // #1011: null guard — file node type may not be registered in defaultNodeConfig
      if (!config) return;
      addNode({
        type: 'file' as CanvasNodeType,
        position,
        data: {
          ...config.data,
          file: result.url || result.file.filename,
          label: result.file.originalName,
        },
        width,
        height,
        style: { width, height },
      } as Omit<CanvasNode, 'id'> & { id?: string });
    },
    [canvasId, addNode, defaultNodeConfig],
  );

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();

    if (event.dataTransfer.types.includes('Files')) {
      event.dataTransfer.dropEffect = 'copy';
      setIsDraggingFile(true);
    } else {
      event.dataTransfer.dropEffect = 'move';
    }
  }, []);

  const onDragLeave = useCallback((event: DragEvent) => {
    // Only reset if leaving the main container
    if (event.currentTarget === event.target) {
      setIsDraggingFile(false);
    }
  }, []);

  const onDrop = useCallback(
    async (
      event: DragEvent,
      screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number },
      handleAddNode: (type: CanvasNodeType, position?: { x: number; y: number }) => void,
    ) => {
      event.preventDefault();
      setIsDraggingFile(false);

      // Get drop position
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      // Check for file drops first — accept all file types
      const files = Array.from(event.dataTransfer.files);
      if (files.length > 0) {
        // 업로드 토스트 초기화
        setUploadToast({ status: 'uploading', current: 0, total: files.length, progress: 0 });

        let succeeded = 0;
        let lastError: string | null = null;
        const failed: { file: File; position: { x: number; y: number } }[] = [];

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (!file) continue;
          const isImage = file.type.startsWith('image/');

          // 파일 타입별 오프셋: 이미지는 2열 그리드, 나머지는 세로 스택
          const offsetPosition = isImage
            ? { x: position.x + (i % 2) * 420, y: position.y + Math.floor(i / 2) * 320 }
            : { x: position.x, y: position.y + i * 180 };

          try {
            await handleFileUpload(file, offsetPosition);
            succeeded += 1;
            setUploadToast({
              status: 'uploading',
              current: succeeded,
              total: files.length,
              progress: Math.round((succeeded / files.length) * 100),
            });
          } catch (err) {
            log.error('Failed to upload file:', err);
            lastError = err instanceof Error ? err.message : '업로드 실패';
            failed.push({ file, position: offsetPosition });
          }
        }

        // #1047: Store failed files for retry
        failedFilesRef.current = failed;

        // 완료 또는 에러 토스트
        if (lastError && succeeded === 0) {
          setUploadToast({
            status: 'error',
            current: succeeded,
            total: files.length,
            progress: 0,
            error: lastError,
            failedCount: failed.length,
          });
        } else if (failed.length > 0) {
          setUploadToast({
            status: 'error',
            current: succeeded,
            total: files.length,
            progress: Math.round((succeeded / files.length) * 100),
            error: `${failed.length} file(s) failed`,
            failedCount: failed.length,
          });
        } else {
          setUploadToast({ status: 'complete', current: succeeded, total: files.length, progress: 100 });
        }

        // Auto-dismiss: 2s for success, 8s for partial failure (retry available)
        const dismissMs = failed.length > 0 ? 8000 : 2000;
        if (uploadToastTimeoutRef.current) clearTimeout(uploadToastTimeoutRef.current);
        uploadToastTimeoutRef.current = setTimeout(() => {
          setUploadToast(null);
          uploadToastTimeoutRef.current = null;
        }, dismissMs);

        return;
      }

      // Handle node type drops from palette
      const type = event.dataTransfer.getData('application/reactflow') as CanvasNodeType;
      if (type) {
        handleAddNode(type, position);
      }
    },
    [handleFileUpload],
  );

  // #1047: Retry failed uploads
  const retryFailedUploads = useCallback(async () => {
    const failed = failedFilesRef.current;
    if (failed.length === 0) return;

    failedFilesRef.current = [];
    setUploadToast({ status: 'uploading', current: 0, total: failed.length, progress: 0 });

    let succeeded = 0;
    const stillFailed: typeof failed = [];

    for (const { file, position } of failed) {
      try {
        await handleFileUpload(file, position);
        succeeded += 1;
        setUploadToast({
          status: 'uploading',
          current: succeeded,
          total: failed.length,
          progress: Math.round((succeeded / failed.length) * 100),
        });
      } catch (err) {
        log.error('Retry upload failed:', err);
        stillFailed.push({ file, position });
      }
    }

    failedFilesRef.current = stillFailed;

    if (stillFailed.length > 0) {
      setUploadToast({
        status: 'error',
        current: succeeded,
        total: failed.length,
        progress: Math.round((succeeded / failed.length) * 100),
        error: `${stillFailed.length} file(s) still failed`,
        failedCount: stillFailed.length,
      });
    } else {
      setUploadToast({ status: 'complete', current: succeeded, total: failed.length, progress: 100 });
    }

    if (uploadToastTimeoutRef.current) clearTimeout(uploadToastTimeoutRef.current);
    uploadToastTimeoutRef.current = setTimeout(() => {
      setUploadToast(null);
      uploadToastTimeoutRef.current = null;
    }, stillFailed.length > 0 ? 8000 : 2000);
  }, [handleFileUpload]);

  return {
    isDraggingFile,
    uploadToast,
    retryFailedUploads,
    onDragOver,
    onDragLeave,
    onDrop,
  };
}
