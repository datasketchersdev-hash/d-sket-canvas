/**
 * useMindmapEdge Unit Tests — #1256, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. depth=0 → strokeWidth=4, opacity=1.0 (root branch)
 * 2. depth=1 → strokeWidth=2.5, opacity=0.85
 * 3. depth=2/3/undefined → strokeWidth=1.5, opacity=0.7 (depth=undefined → fallback 0)
 * 4. branchColor=1..6 → 6-color palette 매핑
 * 5. branchColor 미제공 → DEFAULT_MINDMAP_EDGE_COLOR
 * 6. branchColor=99 (out-of-range) → DEFAULT_MINDMAP_EDGE_COLOR
 * 7. edgePath = "M sx sy C midX sy, midX ty, tx ty" 정확한 포맷
 * 8. data === undefined 안전 처리
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';

import {
  useMindmapEdge,
  buildSCurvePath,
  BRANCH_COLORS,
  DEFAULT_MINDMAP_EDGE_COLOR,
} from '../useMindmapEdge';

describe('useMindmapEdge', () => {
  it('derives stroke styling from depth and branchColor with the documented ladders', () => {
    // 1. Root depth.
    const { result: r0 } = renderHook(() =>
      useMindmapEdge({
        data: { depth: 0, branchColor: 1 },
        sourceX: 0, sourceY: 0, targetX: 100, targetY: 50,
      }),
    );
    expect(r0.current.strokeWidth).toBe(4);
    expect(r0.current.opacity).toBe(1.0);
    expect(r0.current.strokeColor).toBe(BRANCH_COLORS[1]);

    // 2. Depth 1.
    const { result: r1 } = renderHook(() =>
      useMindmapEdge({
        data: { depth: 1, branchColor: 2 },
        sourceX: 0, sourceY: 0, targetX: 1, targetY: 1,
      }),
    );
    expect(r1.current.strokeWidth).toBe(2.5);
    expect(r1.current.opacity).toBe(0.85);
    expect(r1.current.strokeColor).toBe(BRANCH_COLORS[2]);

    // 3. Deep branches: 2, 3, large numbers all collapse to (1.5, 0.7).
    for (const depth of [2, 3, 7]) {
      const { result } = renderHook(() =>
        useMindmapEdge({
          data: { depth, branchColor: 3 },
          sourceX: 0, sourceY: 0, targetX: 1, targetY: 1,
        }),
      );
      expect(result.current.strokeWidth).toBe(1.5);
      expect(result.current.opacity).toBe(0.7);
    }

    // 4. Each palette index resolves correctly.
    for (const idx of [1, 2, 3, 4, 5, 6]) {
      const { result } = renderHook(() =>
        useMindmapEdge({
          data: { depth: 0, branchColor: idx },
          sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
        }),
      );
      expect(result.current.strokeColor).toBe(BRANCH_COLORS[idx]);
    }

    // 5. branchColor undefined → default color.
    const { result: rNoColor } = renderHook(() =>
      useMindmapEdge({
        data: { depth: 0 },
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
      }),
    );
    expect(rNoColor.current.strokeColor).toBe(DEFAULT_MINDMAP_EDGE_COLOR);

    // 6. Out-of-range branchColor → default color (palette returns undefined → fallback).
    const { result: rOOR } = renderHook(() =>
      useMindmapEdge({
        data: { depth: 0, branchColor: 99 },
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
      }),
    );
    expect(rOOR.current.strokeColor).toBe(DEFAULT_MINDMAP_EDGE_COLOR);

    // 7. edgePath formatting — midX is sx + (tx-sx)*0.5.
    const { result: rPath } = renderHook(() =>
      useMindmapEdge({
        data: { depth: 0 },
        sourceX: 10, sourceY: 20, targetX: 50, targetY: 80,
      }),
    );
    expect(rPath.current.edgePath).toBe('M 10 20 C 30 20, 30 80, 50 80');
    // Sanity: pure helper produces the same value.
    expect(buildSCurvePath(10, 20, 50, 80)).toBe('M 10 20 C 30 20, 30 80, 50 80');

    // 8. data undefined → depth fallback 0, default color, default ladder.
    const { result: rNoData } = renderHook(() =>
      useMindmapEdge({
        data: undefined,
        sourceX: 0, sourceY: 0, targetX: 1, targetY: 1,
      }),
    );
    expect(rNoData.current.strokeWidth).toBe(4);
    expect(rNoData.current.opacity).toBe(1.0);
    expect(rNoData.current.strokeColor).toBe(DEFAULT_MINDMAP_EDGE_COLOR);
  });
});
