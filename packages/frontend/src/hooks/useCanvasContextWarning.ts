/**
 * useCanvasContextWarning
 *
 * 캔버스에 노드가 많아 AI 생성 컨텍스트 한계를 초과할 위험이 있을 때
 * 경고 레벨과 메시지를 반환한다.
 *
 * 임계값:
 *   < 50  → 'none'   (경고 없음)
 *   50–99 → 'warn'   (amber — 품질 저하 가능성)
 *   100+  → 'danger' (red   — 컨텍스트 초과 위험)
 *
 */

import { useCanvasNodes } from '@/store/canvasStore';

export type ContextWarningLevel = 'none' | 'warn' | 'danger';

export interface CanvasContextWarning {
  /** 현재 캔버스 노드 수 */
  nodeCount: number;
  /** 경고 레벨 — 'none'이면 경고 없음 */
  level: ContextWarningLevel;
  /** level !== 'none' 단순화 편의 플래그 */
  show: boolean;
}

export function useCanvasContextWarning(): CanvasContextWarning {
  const nodes = useCanvasNodes();
  const nodeCount = nodes.length;

  const level: ContextWarningLevel =
    nodeCount >= 100 ? 'danger'
    : nodeCount >= 50  ? 'warn'
    : 'none';

  return { nodeCount, level, show: level !== 'none' };
}
