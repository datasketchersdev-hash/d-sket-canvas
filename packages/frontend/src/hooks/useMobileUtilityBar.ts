/**
 * useMobileUtilityBar — MobileUtilityBar ViewModel hook (MVVM Phase 1)
 * EPIC #1202 / #1244
 *
 * 비즈니스 로직을 View(MobileUtilityBar.tsx)에서 분리.
 * ⚠️ ReactFlowProvider 내부에서만 호출 가능 (useReactFlow 의존)
 */

import { useState, useCallback } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { useIsMeetingActive } from '@/store/meetingStore';

export interface UseMobileUtilityBarParams {
  onImport?: () => void;
  onExport?: () => void;
  onSettings?: () => void;
}

export interface UseMobileUtilityBarReturn {
  t: ReturnType<typeof useTranslation<'canvas'>>['t'];
  isMeetingActive: boolean;
  isMoreOpen: boolean;
  setIsMoreOpen: (open: boolean) => void;
  hasMoreItems: boolean;
  handleFitView: () => void;
  handleImport: () => void;
  handleExport: () => void;
  handleSettings: () => void;
}

export function useMobileUtilityBar({
  onImport,
  onExport,
  onSettings,
}: UseMobileUtilityBarParams): UseMobileUtilityBarReturn {
  const { fitView } = useReactFlow();
  const { t } = useTranslation('canvas');
  const isMeetingActive = useIsMeetingActive();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const hasMoreItems = onImport != null || onExport != null || onSettings != null;

  const handleFitView = useCallback(() => {
    fitView({ padding: 0.2, duration: 300 });
  }, [fitView]);

  const handleImport = useCallback(() => {
    setIsMoreOpen(false);
    onImport?.();
  }, [onImport]);

  const handleExport = useCallback(() => {
    setIsMoreOpen(false);
    onExport?.();
  }, [onExport]);

  const handleSettings = useCallback(() => {
    setIsMoreOpen(false);
    onSettings?.();
  }, [onSettings]);

  return {
    t,
    isMeetingActive,
    isMoreOpen,
    setIsMoreOpen,
    hasMoreItems,
    handleFitView,
    handleImport,
    handleExport,
    handleSettings,
  };
}
