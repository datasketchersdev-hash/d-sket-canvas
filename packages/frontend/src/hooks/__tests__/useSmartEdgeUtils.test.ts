/**
 * useSmartEdgeUtils Unit Tests — #1252, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 훅이 모든 유틸 함수 + 상수를 반환하는지 확인
 * 2. angleToSide — 4분면 → 방향 매핑
 * 3. getSmartHandleSides — 수평 배치 (source 우측, target 좌측)
 * 4. getHandleXY — 각 핸들 좌표 계산
 * 5. SIDE_TO_POSITION — Position enum 매핑 포함
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Position } from '@xyflow/react';
import { useSmartEdgeUtils } from '../useSmartEdgeUtils';
import type { Node } from '@xyflow/react';

function makeNode(id: string, x: number, y: number, w = 100, h = 50): Node {
  return {
    id,
    position: { x, y },
    data: {},
    type: 'default',
    measured: { width: w, height: h },
  };
}

describe('useSmartEdgeUtils', () => {
  it('모든 유틸 함수 + SIDE_TO_POSITION 반환', () => {
    const { result } = renderHook(() => useSmartEdgeUtils());
    const vm = result.current;
    expect(typeof vm.angleToSide).toBe('function');
    expect(typeof vm.nodeCenter).toBe('function');
    expect(typeof vm.getHandleXY).toBe('function');
    expect(typeof vm.getSmartHandleSides).toBe('function');
    expect(vm.SIDE_TO_POSITION).toBeDefined();
  });

  it('angleToSide — 0° → right, 90° → bottom, -90° → top, 180° → left', () => {
    const { result } = renderHook(() => useSmartEdgeUtils());
    const { angleToSide } = result.current;
    expect(angleToSide(0)).toBe('right');
    expect(angleToSide(90)).toBe('bottom');
    expect(angleToSide(-90)).toBe('top');
    expect(angleToSide(180)).toBe('left');
  });

  it('getSmartHandleSides — 수평 배치 시 source=right, target=left', () => {
    const { result } = renderHook(() => useSmartEdgeUtils());
    const { getSmartHandleSides } = result.current;
    // source at (0,0), target at (300,0) → purely horizontal
    const src = makeNode('a', 0, 0);
    const tgt = makeNode('b', 300, 0);
    const { sourceSide, targetSide } = getSmartHandleSides(src, tgt);
    expect(sourceSide).toBe('right');
    expect(targetSide).toBe('left');
  });

  it('getHandleXY — right 핸들: x=node.x+width, y=node.y+height/2', () => {
    const { result } = renderHook(() => useSmartEdgeUtils());
    const { getHandleXY } = result.current;
    const node = makeNode('n', 10, 20, 100, 50);
    const { x, y } = getHandleXY(node, 'right');
    expect(x).toBe(10 + 100); // 110
    expect(y).toBe(20 + 25);  // 45
  });

  it('SIDE_TO_POSITION — 4방향 모두 Position enum 값', () => {
    const { result } = renderHook(() => useSmartEdgeUtils());
    const { SIDE_TO_POSITION } = result.current;
    expect(SIDE_TO_POSITION.top).toBe(Position.Top);
    expect(SIDE_TO_POSITION.bottom).toBe(Position.Bottom);
    expect(SIDE_TO_POSITION.left).toBe(Position.Left);
    expect(SIDE_TO_POSITION.right).toBe(Position.Right);
  });
});
