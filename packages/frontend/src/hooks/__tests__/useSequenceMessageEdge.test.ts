/**
 * useSequenceMessageEdge Unit Tests — #1251, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. isAsync 우선순위 — data.isAsync > data.isDashed > false
 * 2. selected → strokeWidth 3 (else 2)
 * 3. isAsync → strokeDasharray '6 4' (else undefined)
 * 4. color = SEQUENCE_EDGE_COLOR (indigo-500 토큰)
 * 5. getStraightPath 결과 (edgePath/labelX/labelY) passthrough
 * 6. label passthrough — undefined 안전
 * 7. data === undefined → isAsync=false, label=undefined
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('@xyflow/react', () => ({
  // Deterministic stub: midpoint label, prefixed edge path so we can assert
  // pass-through without depending on the real implementation's exact format.
  getStraightPath: ({ sourceX, sourceY, targetX, targetY }: {
    sourceX: number; sourceY: number; targetX: number; targetY: number;
  }) => [
    `STRAIGHT(${sourceX},${sourceY}->${targetX},${targetY})`,
    (sourceX + targetX) / 2,
    (sourceY + targetY) / 2,
  ] as const,
}));

import {
  useSequenceMessageEdge,
  SEQUENCE_EDGE_COLOR,
} from '../useSequenceMessageEdge';

describe('useSequenceMessageEdge', () => {
  it('derives async/dashed/selected stroke styling and passes path + label through', () => {
    // 1a. Sync, unselected baseline.
    const { result: sync } = renderHook(() =>
      useSequenceMessageEdge({
        data: { label: 'getUser()' },
        sourceX: 0, sourceY: 10, targetX: 100, targetY: 10,
        selected: false,
      }),
    );
    expect(sync.current.isAsync).toBe(false);
    expect(sync.current.strokeWidth).toBe(2);
    expect(sync.current.strokeDasharray).toBeUndefined();
    expect(sync.current.color).toBe(SEQUENCE_EDGE_COLOR);
    expect(sync.current.label).toBe('getUser()');

    // 5. Path + label coords passthrough from getStraightPath stub.
    expect(sync.current.edgePath).toBe('STRAIGHT(0,10->100,10)');
    expect(sync.current.labelX).toBe(50);
    expect(sync.current.labelY).toBe(10);

    // 1b. isAsync = true → dashed.
    const { result: async } = renderHook(() =>
      useSequenceMessageEdge({
        data: { isAsync: true },
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
        selected: false,
      }),
    );
    expect(async.current.isAsync).toBe(true);
    expect(async.current.strokeDasharray).toBe('6 4');
    expect(async.current.label).toBeUndefined();

    // 1c. isDashed legacy fallback when isAsync is undefined.
    const { result: legacy } = renderHook(() =>
      useSequenceMessageEdge({
        data: { isDashed: true },
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
        selected: false,
      }),
    );
    expect(legacy.current.isAsync).toBe(true);
    expect(legacy.current.strokeDasharray).toBe('6 4');

    // 1d. Explicit isAsync=false beats isDashed=true (isAsync ?? isDashed).
    const { result: explicit } = renderHook(() =>
      useSequenceMessageEdge({
        data: { isAsync: false, isDashed: true },
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
        selected: false,
      }),
    );
    expect(explicit.current.isAsync).toBe(false);
    expect(explicit.current.strokeDasharray).toBeUndefined();

    // 2. selected → strokeWidth 3.
    const { result: sel } = renderHook(() =>
      useSequenceMessageEdge({
        data: undefined,
        sourceX: 0, sourceY: 0, targetX: 0, targetY: 0,
        selected: true,
      }),
    );
    expect(sel.current.strokeWidth).toBe(3);

    // 7. data undefined → safe defaults.
    const { result: noData } = renderHook(() =>
      useSequenceMessageEdge({
        data: undefined,
        sourceX: 5, sourceY: 6, targetX: 7, targetY: 8,
        selected: false,
      }),
    );
    expect(noData.current.isAsync).toBe(false);
    expect(noData.current.label).toBeUndefined();
    expect(noData.current.strokeDasharray).toBeUndefined();
    expect(noData.current.edgePath).toBe('STRAIGHT(5,6->7,8)');
  });
});
