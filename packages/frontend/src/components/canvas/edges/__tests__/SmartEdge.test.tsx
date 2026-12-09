/**
 * SmartEdge Component Tests
 *
 * Verifies that SmartEdge:
 *   1. Overrides sourceX/Y and targetX/Y with smart-handle coordinates
 *   2. Passes the correct sourcePosition / targetPosition to DefaultEdge
 *   3. Falls back to original props when source node is not found
 *   4. Falls back to original props when target node is not found
 *   5. Updates coordinates when a node moves (live reactive re-render)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { Position, type Node, type EdgeProps } from '@xyflow/react';
import type { CanvasEdge } from '@/types';

// ── Hoisted mocks ────────────────────────────────────────────────────────────

// vi.hoisted ensures these are created before any vi.mock factories run.
const { mockDefaultEdge, mockUseNodes } = vi.hoisted(() => ({
  mockDefaultEdge: vi.fn().mockReturnValue(null),
  mockUseNodes:    vi.fn<[], Node[]>(),
}));

vi.mock('../DefaultEdge', () => ({ default: mockDefaultEdge }));

vi.mock('@xyflow/react', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('@xyflow/react')>();
  return { ...actual, useNodes: mockUseNodes };
});

import SmartEdge from '../SmartEdge';

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeNode(id: string, x: number, y: number, w = 100, h = 60): Node {
  return {
    id,
    position: { x, y },
    data: {},
    measured: { width: w, height: h },
  } as Node;
}

function makeEdgeProps(
  source: string,
  target: string,
  overrides: Partial<EdgeProps<CanvasEdge>> = {},
): EdgeProps<CanvasEdge> {
  return {
    id: 'e1',
    source,
    target,
    sourceX: 999,
    sourceY: 999,
    targetX: 888,
    targetY: 888,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    data: {} as CanvasEdge['data'],
    selected: false,
    animated: false,
    deletable: true,
    selectable: true,
    style: {},
    ...overrides,
  } as EdgeProps<CanvasEdge>;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SmartEdge', () => {
  beforeEach(() => {
    mockDefaultEdge.mockClear();
    mockUseNodes.mockReset();
  });

  it('overrides sourceX/Y to the right-handle of source when target is to the right', () => {
    // source: (0,0) 100×60 → center (50,30) | right handle: (100, 30)
    // target: (300,0) 100×60 → angle ≈ 0° → source:right, target:left
    // target left handle: (300, 30)
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 300, 0),
    ]);

    render(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourceX).toBe(100);
    expect(received.sourceY).toBe(30);
    expect(received.targetX).toBe(300);
    expect(received.targetY).toBe(30);
  });

  it('sets sourcePosition=Right and targetPosition=Left for horizontal layout', () => {
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 300, 0),
    ]);

    render(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourcePosition).toBe(Position.Right);
    expect(received.targetPosition).toBe(Position.Left);
  });

  it('overrides to top/bottom handles for vertical layout (target below)', () => {
    // source center: (50, 30), target center: (50, 330) → angle ≈ 90°
    // source:bottom, target:top
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 0, 300),
    ]);

    render(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourceX).toBe(50);   // bottom handle x = x + w/2
    expect(received.sourceY).toBe(60);   // bottom handle y = y + h
    expect(received.targetX).toBe(50);   // top handle x = x + w/2
    expect(received.targetY).toBe(300);  // top handle y = y (node top)
    expect(received.sourcePosition).toBe(Position.Bottom);
    expect(received.targetPosition).toBe(Position.Top);
  });

  it('passes all other original props unchanged to DefaultEdge', () => {
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 300, 0),
    ]);
    const originalProps = makeEdgeProps('source', 'target', {
      selected: true,
      data: { label: 'hello', lineWidth: 'thick' } as CanvasEdge['data'],
    });

    render(<SmartEdge {...originalProps} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.selected).toBe(true);
    expect(received.data).toEqual({ label: 'hello', lineWidth: 'thick' });
    expect(received.id).toBe('e1');
  });

  it('falls back to original props when source node is not found', () => {
    mockUseNodes.mockReturnValue([makeNode('target', 300, 0)]);

    const originalProps = makeEdgeProps('missing-source', 'target');
    render(<SmartEdge {...originalProps} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourceX).toBe(999);
    expect(received.sourceY).toBe(999);
    expect(received.targetX).toBe(888);
    expect(received.targetY).toBe(888);
  });

  it('falls back to original props when target node is not found', () => {
    mockUseNodes.mockReturnValue([makeNode('source', 0, 0)]);

    const originalProps = makeEdgeProps('source', 'missing-target');
    render(<SmartEdge {...originalProps} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourceX).toBe(999);
    expect(received.targetX).toBe(888);
  });

  it('falls back when node list is empty', () => {
    mockUseNodes.mockReturnValue([]);

    render(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const received = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(received.sourceX).toBe(999);
    expect(received.targetX).toBe(888);
  });

  it('recomputes positions when nodes move (re-render with new positions)', () => {
    // First render: target to the right
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 300, 0),
    ]);

    const { rerender } = render(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const firstCall = mockDefaultEdge.mock.calls[0][0] as EdgeProps<CanvasEdge>;
    expect(firstCall.sourcePosition).toBe(Position.Right);

    // Second render: target now below source
    mockUseNodes.mockReturnValue([
      makeNode('source', 0, 0),
      makeNode('target', 0, 300),
    ]);

    rerender(<SmartEdge {...makeEdgeProps('source', 'target')} />);

    const secondCall = mockDefaultEdge.mock.calls[1][0] as EdgeProps<CanvasEdge>;
    expect(secondCall.sourcePosition).toBe(Position.Bottom);
  });
});
