/**
 * useBaseNodeHandles Unit Tests — #1264, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. positions 미전달 → 기본 4방향 handles 반환
 * 2. 특정 positions 전달 → 해당 handles만 반환
 * 3. handles 순서 — 전달 순서 보존
 * 4. Position 매핑 정확성 — top/bottom/left/right
 * 5. handleClass 반환 확인
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Position } from '@xyflow/react';
import { useBaseNodeHandles, HANDLE_CLASS } from '../useBaseNodeHandles';

describe('useBaseNodeHandles', () => {
  it('positions 미전달 → 기본 4방향 handles 반환', () => {
    const { result } = renderHook(() => useBaseNodeHandles());
    expect(result.current.handles).toHaveLength(4);
    const positions = result.current.handles.map((h) => h.pos);
    expect(positions).toEqual(['top', 'bottom', 'left', 'right']);
  });

  it('특정 positions 전달 → 해당 handles만 반환', () => {
    const { result } = renderHook(() => useBaseNodeHandles(['top', 'bottom']));
    expect(result.current.handles).toHaveLength(2);
    expect(result.current.handles.map((h) => h.pos)).toEqual(['top', 'bottom']);
  });

  it('단일 position — bottom only', () => {
    const { result } = renderHook(() => useBaseNodeHandles(['bottom']));
    expect(result.current.handles).toHaveLength(1);
    expect(result.current.handles[0].pos).toBe('bottom');
  });

  it('Position 매핑 — top→Position.Top, bottom→Position.Bottom', () => {
    const { result } = renderHook(() => useBaseNodeHandles(['top', 'bottom', 'left', 'right']));
    const map = Object.fromEntries(result.current.handles.map((h) => [h.pos, h.position]));
    expect(map.top).toBe(Position.Top);
    expect(map.bottom).toBe(Position.Bottom);
    expect(map.left).toBe(Position.Left);
    expect(map.right).toBe(Position.Right);
  });

  it('handles 순서 — 전달 순서 보존 (right, left, top)', () => {
    const { result } = renderHook(() => useBaseNodeHandles(['right', 'left', 'top']));
    expect(result.current.handles.map((h) => h.pos)).toEqual(['right', 'left', 'top']);
  });

  it('handleClass = HANDLE_CLASS 상수', () => {
    const { result } = renderHook(() => useBaseNodeHandles());
    expect(result.current.handleClass).toBe(HANDLE_CLASS);
  });
});
