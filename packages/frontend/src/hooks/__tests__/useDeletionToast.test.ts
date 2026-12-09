import { act } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasStore } from '@/store/canvasStore';
import { useHistoryStore } from '@/store/historyStore';
import { useToastStore } from '@/store/toastStore';
import type { CanvasEdge, CanvasNode } from '@/types';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

const canvas = useCanvasStore.getState;
const history = useHistoryStore.getState;
const toasts = useToastStore.getState;
const viewport = { x: 0, y: 0, zoom: 1 };
const settings = { gridEnabled: true, snapToGrid: true, gridSize: 20, showMinimap: false };

function node(id: string): CanvasNode {
  return { id, type: 'text', position: { x: 0, y: 0 }, data: { type: 'text', text: id } };
}

function edge(id: string, source: string, target: string): CanvasEdge {
  return { id, source, target };
}

function pressKey(key: string, ctrlKey = false) {
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key, ctrlKey, bubbles: true, cancelable: true,
    }));
  });
}

function deleteSelection(nodeIds: string[], edgeIds: string[]) {
  act(() => {
    canvas().selectNodes(nodeIds);
    canvas().selectEdges(edgeIds);
  });
  pressKey('Delete');
  const action = toasts().toasts.at(-1)?.action;
  expect(action).toBeDefined();
  return () => act(() => action?.onClick());
}

describe('deletion toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    history().reset();
    toasts().clearToasts();
    canvas().setCanvas(
      'canvas-a',
      'Canvas A',
      ['a', 'b', 'c', 'd'].map(node),
      [edge('attached', 'a', 'c'), edge('selected', 'c', 'd'), edge('untouched', 'c', 'b')],
      viewport,
      settings,
    );
    renderHook(() => useKeyboardShortcuts({ enabled: true }), { wrapper: ReactFlowProvider });
  });

  afterEach(() => {
    cleanup();
    history().reset();
    toasts().clearToasts();
    canvas().clearCanvas();
    vi.useRealTimers();
  });

  it('restores the deleted graph immediately, even before history timers have elapsed', () => {
    const undoA = deleteSelection(['a'], []);
    expect(canvas().nodes.map((item) => item.id)).not.toContain('a');

    undoA();
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(canvas().edges.map((item) => item.id).sort()).toEqual(['attached', 'selected', 'untouched']);
  });

  it('restores only the selected deletion and its edges after later edits and a second deletion', () => {
    const undoA = deleteSelection(['a'], ['selected']);
    expect(canvas().nodes.map((item) => item.id)).not.toContain('a');
    expect(canvas().edges.map((item) => item.id)).toEqual(['untouched']);

    const undoB = deleteSelection(['b'], []);
    act(() => {
      canvas().updateNode('c', { data: { ...node('c').data, text: 'edited after deletion' } });
    });

    undoA();
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['a', 'c', 'd']);
    expect(canvas().edges.map((item) => item.id).sort()).toEqual(['attached', 'selected']);
    expect(canvas().nodes.find((item) => item.id === 'c')?.data.text).toBe('edited after deletion');

    pressKey('z', true);
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['c', 'd']);
    expect(canvas().edges).toEqual([]);
    expect(canvas().nodes.find((item) => item.id === 'c')?.data.text).toBe('edited after deletion');

    pressKey('z', true);
    expect(canvas().nodes.find((item) => item.id === 'c')?.data.text).toBe('c');
    pressKey('y', true);
    pressKey('y', true);
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['a', 'c', 'd']);
    expect(canvas().edges.map((item) => item.id).sort()).toEqual(['attached', 'selected']);
    expect(canvas().nodes.find((item) => item.id === 'c')?.data.text).toBe('edited after deletion');

    undoB();
    undoA();
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(canvas().edges.map((item) => item.id).sort()).toEqual(['attached', 'selected', 'untouched']);
  });

  it('does not let an old toast undo a new deletion of the same node', () => {
    const undoFirst = deleteSelection(['a'], []);
    act(() => vi.runOnlyPendingTimers());
    pressKey('z', true);
    expect(canvas().nodes.map((item) => item.id)).toContain('a');

    const undoSecond = deleteSelection(['a'], []);
    act(() => vi.runOnlyPendingTimers());
    undoFirst();
    expect(canvas().nodes.map((item) => item.id)).not.toContain('a');

    undoSecond();
    expect(canvas().nodes.map((item) => item.id)).toContain('a');
  });

  it('restores a node without reviving links to an endpoint deleted later', () => {
    const undoA = deleteSelection(['a'], []);
    deleteSelection(['c'], []);

    undoA();
    expect(canvas().nodes.map((item) => item.id).sort()).toEqual(['a', 'b', 'd']);
    expect(canvas().edges).toEqual([]);
  });

  it('does not apply an old toast to another canvas that reuses the same IDs', () => {
    const undoA = deleteSelection(['a'], []);
    act(() => vi.runOnlyPendingTimers());
    act(() => {
      canvas().setCanvas('canvas-b', 'Canvas B', [node('c')], [], viewport, settings);
    });

    undoA();
    expect(canvas().nodes.map((item) => item.id)).toEqual(['c']);
    expect(canvas().edges).toEqual([]);
  });
});
