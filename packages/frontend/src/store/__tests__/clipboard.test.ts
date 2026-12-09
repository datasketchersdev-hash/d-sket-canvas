import { act } from 'react';
import { vi } from 'vitest';
import { useCanvasStore } from '../canvasStore';

// Mock historyStore
vi.mock('../historyStore', () => ({
  useHistoryStore: {
    getState: vi.fn(() => ({
      pushHistory: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      canUndo: vi.fn().mockReturnValue(false),
      canRedo: vi.fn().mockReturnValue(false),
      incrementVersion: vi.fn().mockReturnValue(1),
    })),
    subscribe: vi.fn(() => vi.fn()),
  },
}));

// Mock authStore
vi.mock('../authStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({
      user: { id: 'user-1', name: 'Test User' },
    })),
  },
}));

let idCounter = 0;
vi.mock('@/lib/utils', () => ({
  generateId: vi.fn(() => `mock-id-${++idCounter}`),
}));

describe('canvasStore clipboard', () => {
  beforeEach(() => {
    idCounter = 0;
    act(() => {
      useCanvasStore.getState().clearCanvas();
    });
    vi.clearAllMocks();
  });

  const setupNodes = () => {
    act(() => {
      useCanvasStore.getState().addNode({
        id: 'node-a',
        type: 'text',
        position: { x: 100, y: 200 },
        data: { type: 'text', text: 'Hello' },
      });
      useCanvasStore.getState().addNode({
        id: 'node-b',
        type: 'text',
        position: { x: 300, y: 400 },
        data: { type: 'text', text: 'World' },
      });
    });
  };

  describe('copyToClipboard', () => {
    it('copies selected nodes into clipboard', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      const { clipboard } = useCanvasStore.getState();
      expect(clipboard).not.toBeNull();
      expect(clipboard!.nodes).toHaveLength(1);
      expect(clipboard!.nodes[0].id).toBe('node-a');
      expect(clipboard!.edges).toHaveLength(0);
    });

    it('copies edges between copied nodes, ignores edges to external nodes', () => {
      setupNodes();
      act(() => {
        useCanvasStore.getState().addEdge({
          id: 'edge-ab',
          source: 'node-a',
          target: 'node-b',
          type: 'default',
        });
        // external edge: node-b → external-node (not in copy set)
        useCanvasStore.getState().addEdge({
          id: 'edge-ext',
          source: 'node-b',
          target: 'external-node',
          type: 'default',
        });
      });

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a', 'node-b'], ['edge-ab', 'edge-ext']);
      });

      const { clipboard } = useCanvasStore.getState();
      expect(clipboard!.nodes).toHaveLength(2);
      // edge-ab: both endpoints copied → included
      // edge-ext: target not in copy set → excluded
      expect(clipboard!.edges).toHaveLength(1);
      expect(clipboard!.edges[0].id).toBe('edge-ab');
    });

    it('sets empty clipboard when no nodes selected', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard([], []);
      });

      const { clipboard } = useCanvasStore.getState();
      expect(clipboard!.nodes).toHaveLength(0);
    });
  });

  describe('pasteFromClipboard', () => {
    it('returns empty array and does nothing when clipboard is null', () => {
      const result = useCanvasStore.getState().pasteFromClipboard();
      expect(result).toEqual([]);
      expect(useCanvasStore.getState().nodes).toHaveLength(0);
    });

    it('pastes nodes with +30,+30 offset by default', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      let newIds: string[] = [];
      act(() => {
        newIds = useCanvasStore.getState().pasteFromClipboard();
      });

      const state = useCanvasStore.getState();
      expect(newIds).toHaveLength(1);

      const pastedNode = state.nodes.find((n) => n.id === newIds[0]);
      expect(pastedNode).toBeDefined();
      expect(pastedNode!.position).toEqual({ x: 130, y: 230 }); // 100+30, 200+30
      expect(pastedNode!.data.text).toBe('Hello');
    });

    it('pastes with custom offset', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-b'], []);
      });

      let newIds: string[] = [];
      act(() => {
        newIds = useCanvasStore.getState().pasteFromClipboard(50, 100);
      });

      const pastedNode = useCanvasStore.getState().nodes.find((n) => n.id === newIds[0]);
      expect(pastedNode!.position).toEqual({ x: 350, y: 500 }); // 300+50, 400+100
    });

    it('assigns new IDs to pasted nodes', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      let newIds: string[] = [];
      act(() => {
        newIds = useCanvasStore.getState().pasteFromClipboard();
      });

      // Pasted node must have a different ID from original
      expect(newIds[0]).not.toBe('node-a');
    });

    it('pastes edges with remapped node IDs', () => {
      setupNodes();
      act(() => {
        useCanvasStore.getState().addEdge({
          id: 'edge-ab',
          source: 'node-a',
          target: 'node-b',
          type: 'default',
        });
      });

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a', 'node-b'], ['edge-ab']);
      });

      let newIds: string[] = [];
      act(() => {
        newIds = useCanvasStore.getState().pasteFromClipboard();
      });

      const state = useCanvasStore.getState();
      // New edge should reference new node IDs, not originals
      const pastedEdges = state.edges.filter(
        (e) => newIds.includes(e.source) || newIds.includes(e.target)
      );
      expect(pastedEdges).toHaveLength(1);
      expect(pastedEdges[0].source).not.toBe('node-a');
      expect(pastedEdges[0].target).not.toBe('node-b');
      expect(newIds).toContain(pastedEdges[0].source);
      expect(newIds).toContain(pastedEdges[0].target);
    });

    it('selects pasted nodes and deselects previous selection', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().selectNodes(['node-a']);
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      let newIds: string[] = [];
      act(() => {
        newIds = useCanvasStore.getState().pasteFromClipboard();
      });

      const state = useCanvasStore.getState();
      expect(state.selectedNodeIds).toEqual(newIds);
      // Original node-a should be deselected
      const originalNode = state.nodes.find((n) => n.id === 'node-a');
      expect(originalNode!.selected).toBe(false);
    });

    it('preserves clipboard after paste (allows multiple pastes)', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      act(() => {
        useCanvasStore.getState().pasteFromClipboard();
      });

      // Clipboard still intact for another paste
      expect(useCanvasStore.getState().clipboard).not.toBeNull();
      expect(useCanvasStore.getState().clipboard!.nodes).toHaveLength(1);
    });

    it('marks canvas as dirty after paste', () => {
      setupNodes();

      act(() => {
        useCanvasStore.getState().copyToClipboard(['node-a'], []);
      });

      act(() => {
        useCanvasStore.getState().pasteFromClipboard();
      });

      expect(useCanvasStore.getState().isDirty).toBe(true);
    });
  });
});
