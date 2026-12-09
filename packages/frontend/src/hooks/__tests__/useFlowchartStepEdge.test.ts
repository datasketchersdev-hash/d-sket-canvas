/**
 * useFlowchartStepEdge Unit Tests — #1250 MVVM ViewModel
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('@xyflow/react', () => ({
  Position: {
    Top: 'top',
    Right: 'right',
    Bottom: 'bottom',
    Left: 'left',
  },
  // 호출된 옵션을 path 문자열에 인코딩하여 검증 가능하게
  getSmoothStepPath: (opts: { borderRadius?: number; sourceX: number; sourceY: number; targetX: number; targetY: number }) => [
    `M${opts.sourceX},${opts.sourceY} L${opts.targetX},${opts.targetY} R${opts.borderRadius}`,
    (opts.sourceX + opts.targetX) / 2,
    (opts.sourceY + opts.targetY) / 2,
  ],
}));

import { useFlowchartStepEdge } from '../mvvm/useFlowchartStepEdge';
import { Position } from '@xyflow/react';

const baseOpts = {
  sourceX: 0,
  sourceY: 0,
  targetX: 100,
  targetY: 50,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
};

describe('useFlowchartStepEdge', () => {
  it('파생 상태(label/branchType/path/색상/굵기) 계산 — selected/branchType 분기', () => {
    // unselected + branchType=yes
    const { result: yes } = renderHook(() =>
      useFlowchartStepEdge({
        ...baseOpts,
        selected: false,
        data: { label: 'Yes', branchType: 'yes' },
      }),
    );
    expect(yes.current.label).toBe('Yes');
    expect(yes.current.branchType).toBe('yes');
    expect(yes.current.strokeColor).toBe('var(--color-border-strong)');
    expect(yes.current.strokeWidth).toBe(2);
    expect(yes.current.labelColor).toContain('bg-green-100');
    expect(yes.current.edgePath).toBe('M0,0 L100,50 R8'); // borderRadius 8 인가
    expect(yes.current.labelX).toBe(50);
    expect(yes.current.labelY).toBe(25);

    // selected + branchType=no
    const { result: no } = renderHook(() =>
      useFlowchartStepEdge({
        ...baseOpts,
        selected: true,
        data: { label: 'No', branchType: 'no' },
      }),
    );
    expect(no.current.strokeColor).toBe('var(--color-primary-500)');
    expect(no.current.strokeWidth).toBe(2.5);
    expect(no.current.labelColor).toContain('bg-red-100');

    // data 없음 → branchType=default, label undefined
    const { result: def } = renderHook(() =>
      useFlowchartStepEdge({ ...baseOpts, selected: false, data: undefined }),
    );
    expect(def.current.label).toBeUndefined();
    expect(def.current.branchType).toBe('default');
    expect(def.current.labelColor).toContain('var(--color-surface)');
  });
});
