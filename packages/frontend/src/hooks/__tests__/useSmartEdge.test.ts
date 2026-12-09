/**
 * useSmartEdge Unit Tests — #1262, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 노드를 찾을 수 없을 때 → 원본 props 그대로 반환 (fallback)
 * 2. 노드를 찾았을 때 → 스마트 핸들 계산 결과로 coords 오버라이드
 * 3. 오버라이드 시 나머지 original props 보존 확인
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Position } from '@xyflow/react';
import type { EdgeProps } from '@xyflow/react';
import type { CanvasEdge } from '@/types';

// useNodes mock — 테스트마다 반환값 교체
const mockNodes: ReturnType<typeof vi.fn> = vi.fn(() => []);

vi.mock('@xyflow/react', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('@xyflow/react')>();
  return {
    ...actual,
    useNodes: () => mockNodes(),
  };
});

import { useSmartEdge } from '../useSmartEdge';

// ── helpers ──────────────────────────────────────────────────────────────────

function makeNode(id: string, x: number, y: number, w = 100, h = 50) {
  return {
    id,
    position: { x, y },
    data: {},
    measured: { width: w, height: h },
    type: 'default',
  };
}

const BASE_PROPS = {
  id: 'e1',
  source: 'node-a',
  target: 'node-b',
  sourceX: 0,
  sourceY: 0,
  targetX: 200,
  targetY: 200,
  sourcePosition: Position.Bottom,
  targetPosition: Position.Top,
  selected: false,
  animated: false,
  data: {},
  markerEnd: undefined,
  markerStart: undefined,
  style: undefined,
  label: undefined,
  labelStyle: undefined,
  labelShowBg: undefined,
  labelBgStyle: undefined,
  labelBgPadding: undefined,
  labelBgBorderRadius: undefined,
  interactionWidth: undefined,
} as unknown as EdgeProps<CanvasEdge>;

// ── tests ─────────────────────────────────────────────────────────────────────

describe('useSmartEdge', () => {
  it('returns original props when source or target node is missing (fallback)', () => {
    mockNodes.mockReturnValue([]); // no nodes in store

    const { result } = renderHook(() => useSmartEdge(BASE_PROPS));

    expect(result.current.resolvedProps).toBe(BASE_PROPS);
  });

  it('overrides sourceX/Y and targetX/Y when both nodes are found', () => {
    // source: (0,0) 100×50  → center (50,25)  → right handle: (100, 25)
    // target: (300,0) 100×50 → center (350,25) → left handle:  (300, 25)
    // horizontal layout (angle≈0°) → source exits right, target enters left
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 300, 0),
    ]);

    const { result } = renderHook(() => useSmartEdge(BASE_PROPS));
    const { resolvedProps: rp } = result.current;

    // Exact computed coords: source right handle, target left handle
    expect(rp.sourceX).toBe(100); // node-a.x(0) + width(100)
    expect(rp.sourceY).toBe(25);  // node-a.y(0) + height(50)/2
    expect(rp.targetX).toBe(300); // node-b.x(300)
    expect(rp.targetY).toBe(25);  // node-b.y(0) + height(50)/2

    expect(rp.sourcePosition).toBe(Position.Right);
    expect(rp.targetPosition).toBe(Position.Left);
  });

  it('preserves other original props (id, data, selected) after override', () => {
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 200, 0),
    ]);

    const { result } = renderHook(() => useSmartEdge(BASE_PROPS));
    const { resolvedProps: rp } = result.current;

    expect(rp.id).toBe(BASE_PROPS.id);
    expect(rp.source).toBe(BASE_PROPS.source);
    expect(rp.target).toBe(BASE_PROPS.target);
    expect(rp.selected).toBe(BASE_PROPS.selected);
  });

  it('uses explicit fromSide/toSide before nearest-side auto routing', () => {
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 300, 0),
    ]);

    const { result } = renderHook(() => useSmartEdge({
      ...BASE_PROPS,
      data: { fromSide: 'bottom', toSide: 'top' },
    } as EdgeProps<CanvasEdge>));
    const { resolvedProps: rp } = result.current;

    expect(rp.sourceX).toBe(50);
    expect(rp.sourceY).toBe(50);
    expect(rp.targetX).toBe(350);
    expect(rp.targetY).toBe(0);
    expect(rp.sourcePosition).toBe(Position.Bottom);
    expect(rp.targetPosition).toBe(Position.Top);
  });

  it('routes decision-tree side branches through left/right instead of forcing bottom', () => {
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 300, 20),
    ]);

    const { result } = renderHook(() => useSmartEdge({
      ...BASE_PROPS,
      data: { relation: 'parent-child' },
    } as EdgeProps<CanvasEdge>));
    const { resolvedProps: rp } = result.current;

    expect(rp.sourceX).toBe(100);
    expect(rp.sourceY).toBe(25);
    expect(rp.targetX).toBe(300);
    expect(rp.targetY).toBe(45);
    expect(rp.sourcePosition).toBe(Position.Right);
    expect(rp.targetPosition).toBe(Position.Left);
  });

  it('keeps decision-tree descendants below the parent on bottom-to-top routing', () => {
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 20, 220),
    ]);

    const { result } = renderHook(() => useSmartEdge({
      ...BASE_PROPS,
      data: { relation: 'parent-child' },
    } as EdgeProps<CanvasEdge>));
    const { resolvedProps: rp } = result.current;

    expect(rp.sourceX).toBe(50);
    expect(rp.sourceY).toBe(50);
    expect(rp.targetX).toBe(70);
    expect(rp.targetY).toBe(220);
    expect(rp.sourcePosition).toBe(Position.Bottom);
    expect(rp.targetPosition).toBe(Position.Top);
  });

  it('ignores explicit source top side for decision-tree edges and uses geometry fallback', () => {
    mockNodes.mockReturnValue([
      makeNode('node-a', 0, 0),
      makeNode('node-b', 20, 220),
    ]);

    const { result } = renderHook(() => useSmartEdge({
      ...BASE_PROPS,
      data: { relation: 'parent-child', fromSide: 'top' },
    } as EdgeProps<CanvasEdge>));
    const { resolvedProps: rp } = result.current;

    expect(rp.sourcePosition).toBe(Position.Bottom);
    expect(rp.sourceX).toBe(50);
    expect(rp.sourceY).toBe(50);
    expect(rp.targetPosition).toBe(Position.Top);
  });
});
