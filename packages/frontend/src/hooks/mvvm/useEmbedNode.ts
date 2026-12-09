import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { useCanvasActions } from '@/store/canvasStore';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

const EMBED_BORDER_CLASSES: Record<string, string> = {
  '1': 'border-red-400 dark:border-red-600',
  '2': 'border-orange-400 dark:border-orange-600',
  '3': 'border-yellow-400 dark:border-yellow-600',
  '4': 'border-green-400 dark:border-green-600',
  '5': 'border-blue-400 dark:border-blue-600',
  '6': 'border-purple-400 dark:border-purple-600',
};

function extractYouTubeId(url?: string): string | null {
  if (!url) return null;

  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/embed\/|youtube\.com\/v\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

function getEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}`;
}

function getThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
}

export function useEmbedNode({
  id,
  data,
}: {
  id: string;
  data: CanvasNode['data'];
}) {
  const { t } = useTranslation('canvas');
  const [isEditing, setIsEditing] = useState(false);
  const [url, setUrl] = useState(data.url ?? '');
  const [showEmbed, setShowEmbed] = useState(false);
  const { updateNode } = useCanvasActions();

  const borderClass = useMemo(
    () => data.color ? (EMBED_BORDER_CLASSES[data.color] ?? 'border-[var(--color-border)]') : 'border-[var(--color-border)]',
    [data.color]
  );

  const videoId = useMemo(() => extractYouTubeId(data.url), [data.url]);
  const embedUrl = useMemo(() => videoId ? getEmbedUrl(videoId) : null, [videoId]);
  const thumbnailUrl = useMemo(() => videoId ? getThumbnailUrl(videoId) : null, [videoId]);

  useEffect(() => {
    setUrl(data.url ?? '');
  }, [data.url]);

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) {
      setIsEditing(true);
    }
  }, [data.locked]);

  const handleDoubleTap = useTouchDoubleTap(handleDoubleClick);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (url !== data.url) {
      updateNode(id, { data: { ...data, url } });
      setShowEmbed(false);
    }
  }, [id, data, url, updateNode]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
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
    [data.url, handleBlur]
  );

  const handlePlayClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setShowEmbed(true);
  }, []);

  const handleOpenExternal = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (videoId) {
      window.open(`https://www.youtube.com/watch?v=${videoId}`, '_blank', 'noopener,noreferrer');
    }
  }, [videoId]);

  return {
    t,
    isEditing,
    url,
    setUrl,
    showEmbed,
    borderClass,
    videoId,
    embedUrl,
    thumbnailUrl,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleKeyDown,
    handlePlayClick,
    handleOpenExternal,
  };
}
