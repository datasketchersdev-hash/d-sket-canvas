/**
 * useFileNodeUtils — ViewModel for FileNode (#1241)
 *
 * Extracts all stateful logic from FileNode:
 * - imageErrored state
 * - derived file metadata (filename, ext, category, fileSizeLabel, colorClass)
 * - resolved file URL
 * - upload state via useFileUpload
 * - event handlers
 */
import { useState, useMemo, useCallback } from 'react';
import type { NodeProps } from '@xyflow/react';
import { File } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { getNodeColorClass } from '@/lib/node-colors';
import { getFileExtension, getFileCategory, getIconForFile } from '@/components/canvas/nodes/FileNodeUtils';
import { useResolvedFileUrl, useFileUpload } from '@/components/canvas/nodes/FileNodeUpload';

export function useFileNodeUtils({ id, data }: Pick<NodeProps<CanvasNode>, 'id' | 'data'>) {
  const { t } = useTranslation('canvas');
  const [imageErrored, setImageErrored] = useState(false);

  const {
    isUploading,
    uploadProgress,
    fileInputRef,
    handleFileChange,
    triggerFileSelect,
  } = useFileUpload({ nodeId: id, nodeData: data });

  const filename = useMemo(
    () => data.file?.split('/').pop() || data.label || t('nodes.fileUploadHint'),
    [data.file, data.label, t],
  );

  const ext = useMemo(() => (data.file ? getFileExtension(data.file) : ''), [data.file]);
  const category = useMemo(() => getFileCategory(ext), [ext]);

  const fileSizeLabel = useMemo(() => {
    const size = (data as Record<string, unknown>).fileSize as number | undefined;
    if (!size) return null;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }, [data]);

  const colorClass = useMemo(
    () => getNodeColorClass(data.color, 'border-[var(--color-border)] bg-[var(--color-surface)]'),
    [data.color],
  );

  const resolvedFileUrl = useResolvedFileUrl(data.file);

  const handleImageError = useCallback(() => setImageErrored(true), []);

  const handleDownload = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (resolvedFileUrl) window.open(resolvedFileUrl, '_blank');
    },
    [resolvedFileUrl],
  );

  const handleOpenFile = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (resolvedFileUrl) window.open(resolvedFileUrl, '_blank');
    },
    [resolvedFileUrl],
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      triggerFileSelect(e);
    },
    [triggerFileSelect],
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!data.file) triggerFileSelect(e);
    },
    [data.file, triggerFileSelect],
  );

  const hasFileUrl = Boolean(data.file);
  const InfoIcon = hasFileUrl ? getIconForFile(ext, category) : File;

  return {
    imageErrored,
    isUploading,
    uploadProgress,
    fileInputRef,
    handleFileChange,
    filename,
    ext,
    category,
    fileSizeLabel,
    colorClass,
    resolvedFileUrl,
    handleImageError,
    handleDownload,
    handleOpenFile,
    handleDoubleClick,
    handleTouchEnd,
    hasFileUrl,
    InfoIcon,
  };
}
