/**
 * useSmartEdgeUtils — SmartEdge 유틸리티 ViewModel 훅 (#1252)
 *
 * MVVM Phase 1: smartEdgeUtils.ts 순수 함수들을 훅 레이어로 노출.
 * 컴포넌트/훅이 components/ 디렉터리를 직접 import하지 않도록
 * hooks/ 계층을 경유하는 MVVM 경계를 확립한다.
 *
 * 의존 계층:
 *   SmartEdge (View) → useSmartEdge (VM) → useSmartEdgeUtils (utils VM) → smartEdgeUtils (domain)
 */

import {
  angleToSide,
  nodeCenter,
  getHandleXY,
  getDecisionTreeHandleSides,
  getSmartHandleSides,
  SIDE_TO_POSITION,
  type HandleSide,
} from '@/components/canvas/edges/smartEdgeUtils';

export type { HandleSide };

export interface UseSmartEdgeUtilsReturn {
  angleToSide: typeof angleToSide;
  nodeCenter: typeof nodeCenter;
  getHandleXY: typeof getHandleXY;
  getDecisionTreeHandleSides: typeof getDecisionTreeHandleSides;
  getSmartHandleSides: typeof getSmartHandleSides;
  SIDE_TO_POSITION: typeof SIDE_TO_POSITION;
}

export function useSmartEdgeUtils(): UseSmartEdgeUtilsReturn {
  return {
    angleToSide,
    nodeCenter,
    getHandleXY,
    getDecisionTreeHandleSides,
    getSmartHandleSides,
    SIDE_TO_POSITION,
  };
}
