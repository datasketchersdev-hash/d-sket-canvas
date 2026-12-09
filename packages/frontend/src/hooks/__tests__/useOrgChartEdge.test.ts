/**
 * useOrgChartEdge Unit Tests — #1253, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. edgePath — getSmoothStepPath 결과(SVG path 문자열) 반환
 * 2. edgeStyle — selected=false 기본 스타일
 * 3. edgeStyle — selected=true 하이라이트 스타일
 * 4. edgeStyle — 외부 style prop 병합 확인
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Position } from '@xyflow/react';
import { useOrgChartEdge } from '../useOrgChartEdge';

const BASE_PARAMS = {
  sourceX: 0,
  sourceY: 0,
  sourcePosition: Position.Bottom,
  targetX: 100,
  targetY: 100,
  targetPosition: Position.Top,
};

describe('useOrgChartEdge', () => {
  it('returns a non-empty SVG path string', () => {
    const { result } = renderHook(() => useOrgChartEdge(BASE_PARAMS));
    expect(typeof result.current.edgePath).toBe('string');
    expect(result.current.edgePath.length).toBeGreaterThan(0);
  });

  it('applies default (unselected) stroke styles', () => {
    const { result } = renderHook(() =>
      useOrgChartEdge({ ...BASE_PARAMS, selected: false }),
    );
    expect(result.current.edgeStyle.stroke).toBe('var(--color-border-strong)');
    expect(result.current.edgeStyle.strokeWidth).toBe(2);
  });

  it('applies highlighted stroke styles when selected', () => {
    const { result } = renderHook(() =>
      useOrgChartEdge({ ...BASE_PARAMS, selected: true }),
    );
    expect(result.current.edgeStyle.stroke).toBe('var(--color-indigo-500, #6366f1)');
    expect(result.current.edgeStyle.strokeWidth).toBe(2.5);
  });

  it('merges external style prop into edgeStyle', () => {
    const { result } = renderHook(() =>
      useOrgChartEdge({ ...BASE_PARAMS, style: { opacity: 0.5 } }),
    );
    expect(result.current.edgeStyle.opacity).toBe(0.5);
  });
});
