import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { CanvasNode, CanvasEdge } from '@/types';

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  clear: vi.fn(),
  invalidate: vi.fn(),
  offset: vi.fn(() => ({ x: 40, y: 70 })),
  generatedNodes: [] as CanvasNode[],
  generatedEdges: [] as CanvasEdge[],
}));
vi.mock('@/store/aiStore', () => ({
  useAIStore: Object.assign(
    () => ({ cancelGeneration: mocks.cancel, clearGeneration: mocks.clear }),
    {
      getState: () => ({
        diagramType: 'flowchart',
        generatedNodes: mocks.generatedNodes,
        generatedEdges: mocks.generatedEdges,
      }),
    }
  ),
  useIsGenerating: () => false,
  useIsUpgradeRequired: () => false,
  useGenerationStep: () => '',
  useGeneratedNodes: () => mocks.generatedNodes,
  useGeneratedEdges: () => mocks.generatedEdges,
  usePlacementOffset: () => ({ x: 0, y: 0 }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock('@/lib/api/transformers', () => ({
  smartTransformNode: (v: unknown) => v,
  smartTransformEdge: (v: unknown) => v,
}));
vi.mock('@/lib/ai/diagramLayout', () => ({ computePlacementOffset: mocks.offset }));
vi.mock('@/lib/logger', () => ({ loggers: { editor: { error: vi.fn() } } }));
vi.mock('@/store/toastStore', () => ({ toast: { error: vi.fn() } }));
import { useAIGeneration } from '../useAIGeneration';

const node = (id: string): CanvasNode => ({
  id,
  type: 'text',
  position: { x: 200, y: 0 },
  data: { text: 'Synthetic workplace step' },
});
const edge = (p: string): CanvasEdge => ({ id: p + 'e', source: p + 'a', target: p + 'b' });
describe('AI completion and saved canvas identity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generatedNodes = [];
    mocks.generatedEdges = [];
    mocks.clear.mockImplementation(() => {
      mocks.generatedNodes = [];
      mocks.generatedEdges = [];
    });
  });
  function setup(p: string, existingNodes: CanvasNode[] = [], existingEdges: CanvasEdge[] = []) {
    mocks.generatedNodes = [node(p + 'a'), node(p + 'b')];
    mocks.generatedEdges = [edge(p)];
    const addNode = vi.fn(),
      addEdge = vi.fn();
    const h = renderHook(() =>
      useAIGeneration({
        nodes: existingNodes,
        edges: existingEdges,
        addNode,
        addEdge,
        fitView: vi.fn(),
        closeDialog: vi.fn(),
      })
    );
    return { ...h, addNode, addEdge };
  }
  it('keeps saved IDs, edge endpoints and positions instead of generating another graph', () => {
    const p = 'ai-persisted-task-',
      h = setup(p);
    expect(h.addNode.mock.calls.map((c) => c[0].id)).toEqual([p + 'a', p + 'b']);
    expect(h.addNode.mock.calls[0][0].position).toEqual({ x: 200, y: 0 });
    expect(h.addEdge.mock.calls[0][0]).toMatchObject(edge(p));
    expect(mocks.offset).not.toHaveBeenCalled();
    h.unmount();
  });
  it('does not add duplicates when a saved result is replayed after reload', () => {
    const p = 'ai-persisted-task-',
      h = setup(p, [node(p + 'a'), node(p + 'b')], [edge(p)]);
    expect(h.addNode).not.toHaveBeenCalled();
    expect(h.addEdge).not.toHaveBeenCalled();
    h.unmount();
  });
  it('retains collision-safe placement for guest results not saved by the server', () => {
    const h = setup('');
    expect(mocks.offset).toHaveBeenCalledOnce();
    expect(h.addNode.mock.calls[0][0].position).toEqual({ x: 240, y: 70 });
    expect(h.addEdge.mock.calls[0][0].source).toBe(h.addNode.mock.calls[0][0].id);
    h.unmount();
  });
});
