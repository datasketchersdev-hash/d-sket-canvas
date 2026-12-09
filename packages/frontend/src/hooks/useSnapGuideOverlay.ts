/**
 * useSnapGuideOverlay — SnapGuideOverlay ViewModel 훅 (#1260)
 *
 * MVVM Phase 1: canvas/SnapGuideOverlay 비즈 로직을 View에서 분리.
 * - useViewport() 호출 + 뷰포트 좌표 변환
 * - visible 파생값 (guides.length > 0)
 * - 각 가이드라인의 SVG line 속성 사전 계산
 */

import { useViewport } from '@xyflow/react';
import type { GuideLine } from './useSnapGuide';

// ── types ─────────────────────────────────────────────────────────────────────

export interface ComputedLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeDasharray: string;
}

export interface UseSnapGuideOverlayReturn {
  visible: boolean;
  lines: ComputedLine[];
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useSnapGuideOverlay(guides: GuideLine[]): UseSnapGuideOverlayReturn {
  const { x: vx, y: vy, zoom } = useViewport();

  const visible = guides.length > 0;

  const lines: ComputedLine[] = guides.map((guide, i) => {
    const stroke =
      guide.type === 'center'
        ? 'var(--snap-guide-center)'
        : 'var(--snap-guide-edge)';
    const strokeDasharray = guide.type === 'center' ? '4 3' : 'none';

    if (guide.orientation === 'vertical') {
      return {
        key: `v-${i}`,
        x1: guide.position * zoom + vx,
        y1: guide.start * zoom + vy,
        x2: guide.position * zoom + vx,
        y2: guide.end * zoom + vy,
        stroke,
        strokeDasharray,
      };
    } else {
      return {
        key: `h-${i}`,
        x1: guide.start * zoom + vx,
        y1: guide.position * zoom + vy,
        x2: guide.end * zoom + vx,
        y2: guide.position * zoom + vy,
        stroke,
        strokeDasharray,
      };
    }
  });

  return { visible, lines };
}
