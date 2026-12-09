/**
 * useCanvasWatermark — #1263 MVVM ViewModel
 *
 * CanvasWatermark 컴포넌트의 비즈니스 로직 캡슐화:
 * - 사용자 플랜에서 isPro 도출 → shouldRender 결정
 * - 클릭 시 /billing?tab=plans 로 이동하는 handleUpgrade
 *
 * View(CanvasWatermark.tsx) 는 이 훅 결과만 소비.
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { usePlanLimits } from '@/hooks/usePlanLimits';

export interface UseCanvasWatermarkResult {
  /** Pro/Enterprise 가 아닐 때만 true — false 면 View 는 null 렌더 */
  shouldRender: boolean;
  /** /billing?tab=plans 로 이동 */
  handleUpgrade: () => void;
}

export function useCanvasWatermark(): UseCanvasWatermarkResult {
  const { isPro } = usePlanLimits();
  const navigate = useNavigate();

  const handleUpgrade = useCallback(() => {
    navigate('/billing?tab=plans');
  }, [navigate]);

  return {
    shouldRender: !isPro,
    handleUpgrade,
  };
}
