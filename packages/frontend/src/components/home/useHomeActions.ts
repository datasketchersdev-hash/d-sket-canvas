/**
 * useHomeActions — Home 페이지 캔버스 생성 + 플랜 제한 훅
 *
 * 캔버스 생성 뮤테이션, 플랜 한도 체크, 뷰모드 퍼시스트를 담당합니다.
 *
 * 이슈: #540
 */

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createCanvas } from '@/lib/api/canvas';
import { usePlanLimits, isAtLimit } from '@/hooks/usePlanLimits';
import { ApiError } from '@/lib/api';
import { logger } from '@/lib/logger';
import { toast } from '@/hooks/mvvm/useToastVM';
import { getErrorMessage } from '@/lib/errors';
import type { ViewMode } from './types';

interface UseHomeActionsOptions {
  folderId: string | null;
  totalCanvasCount: number;
}

export function useHomeActions({ folderId, totalCanvasCount }: UseHomeActionsOptions) {
  const { t } = useTranslation('home');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // ── View mode ─────────────────────────────────────────────────────────────
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('home-view-mode') as ViewMode) || 'grid';
  });

  useEffect(() => {
    localStorage.setItem('home-view-mode', viewMode);
  }, [viewMode]);

  // ── Plan limits ───────────────────────────────────────────────────────────
  const planLimits = usePlanLimits();
  const isAtCanvasLimit = isAtLimit(totalCanvasCount, planLimits.maxCanvases);

  const [planLimitOpen, setPlanLimitOpen] = useState(false);

  // ── Canvas creation ───────────────────────────────────────────────────────
  const createCanvasMutation = useMutation({
    mutationFn: () => createCanvas({ name: t('actions.defaultCanvasName'), folderId: folderId || undefined }),
    onSuccess: (data) => {
      navigate(`/canvas/${data.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'PLAN_CANVAS_LIMIT') {
        setPlanLimitOpen(true);
        return;
      }
      logger.error('Failed to create canvas:', error);
      toast.error(t('actions.createFailed'), getErrorMessage(error));
    },
  });

  const handleCreateBlankCanvas = () => {
    if (isAtCanvasLimit) { setPlanLimitOpen(true); return; }
    createCanvasMutation.mutate();
  };

  const handleCreateWithTemplate = (setTemplatePickerOpen: (open: boolean) => void) => {
    if (isAtCanvasLimit) { setPlanLimitOpen(true); return; }
    setTemplatePickerOpen(true);
  };

  const handleCanvasCreated = (canvasId: string) => {
    navigate(`/canvas/${canvasId}`);
    queryClient.invalidateQueries({ queryKey: ['canvases'] });
  };

  return {
    viewMode,
    setViewMode,
    planLimits,
    isAtCanvasLimit,
    planLimitOpen,
    setPlanLimitOpen,
    createCanvasMutation,
    handleCreateBlankCanvas,
    handleCreateWithTemplate,
    handleCanvasCreated,
  };
}
