import { vi } from "vitest";
import { act } from 'react';
import { useCanvasStore } from '../canvasStore';
import { useHistoryStore } from '../historyStore';

// Mock historyStore
// Use a stable mock state so getState() always returns the same vi.fn() objects
vi.mock('../historyStore', () => {
  const _state = {
    pushHistory: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: vi.fn().mockReturnValue(true),
    canRedo: vi.fn().mockReturnValue(true),
    incrementVersion: vi.fn().mockReturnValue(1),
    clearHistory: vi.fn(),
    clearHistoryLoadError: vi.fn(),
  };
  return {
    useHistoryStore: {
      getState: vi.fn(() => _state),
      subscribe: vi.fn(() => vi.fn()),
    },
  };
});

// Mock authStore
vi.mock('../authStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({
      user: { id: 'user-123', name: 'Test User' },
    })),
  },
}));

// Mock generateId
vi.mock('@/lib/utils', () => ({
  generateId: vi.fn(() => 'mock-id-' + Math.random().toString(36).substring(2, 11)),
}));

/**
 * canvasStore Unit Tests
 *
 * Tests canvas state management including:
 * - Node CRUD operations
 * - Edge CRUD operations
 * - Selection management
 * - History integration (no dual recording)
 * - Collaboration state
 */
describe('canvasStore', () => {
  beforeEach(() => {
    // Reset store state before each test
    const { clearCanvas, clearHistory } = useCanvasStore.getState();
    clearCanvas();
    clearHistory();
    vi.clearAllMocks();
  });

  describe('Canvas Operations', () => {
    describe('setCanvas', () => {
      it('should set canvas data and reset selection', () => {
        const { setCanvas, nodes, edges, canvasId, canvasName } = useCanvasStore.getState();

        act(() => {
          setCanvas(
            'canvas-123',
            'My Canvas',
            [{ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} }],
            [{ id: 'edge-1', source: 'node-1', target: 'node-2' }],
            { x: 0, y: 0, zoom: 1 },
            { gridEnabled: true, snapToGrid: true, gridSize: 20 },
          );
        });

        const state = useCanvasStore.getState();
        expect(state.canvasId).toBe('canvas-123');
        expect(state.canvasName).toBe('My Canvas');
        expect(state.nodes).toHaveLength(1);
        expect(state.edges).toHaveLength(1);
        expect(state.selectedNodeIds).toHaveLength(0);
        expect(state.isDirty).toBe(false);
        expect(state.settings.showMinimap).toBe(false);
      });
    });

    describe('clearCanvas', () => {
      it('should reset to initial state', () => {
        const { setCanvas, clearCanvas } = useCanvasStore.getState();

        act(() => {
          setCanvas('canvas-123', 'Test', [], [], { x: 0, y: 0, zoom: 1 }, {});
          clearCanvas();
        });

        const state = useCanvasStore.getState();
        expect(state.canvasId).toBeNull();
        expect(state.nodes).toHaveLength(0);
        expect(state.edges).toHaveLength(0);
      });
    });
  });

  describe('Node Operations', () => {
    describe('addNode', () => {
      it('should add a node and return its ID', () => {
        const { addNode } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode({
            type: 'default',
            position: { x: 100, y: 100 },
            data: { label: 'Test Node' },
          });
        });

        const { nodes } = useCanvasStore.getState();
        expect(nodes).toHaveLength(1);
        expect(nodes[0].position).toEqual({ x: 100, y: 100 });
        expect(nodes[0].data.label).toBe('Test Node');
      });

      it('should push to history store (single recording)', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const { addNode } = useCanvasStore.getState();

        act(() => {
          addNode({
            type: 'default',
            position: { x: 0, y: 0 },
            data: {},
          });
        });

        // Should call pushHistory exactly once (no dual recording)
        expect(mockHistoryStore.pushHistory).toHaveBeenCalledTimes(1);
        expect(mockHistoryStore.pushHistory).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'node:create',
          }),
        );
      });

      it('should set isDirty to true', () => {
        const { addNode } = useCanvasStore.getState();

        act(() => {
          addNode({
            type: 'default',
            position: { x: 0, y: 0 },
            data: {},
          });
        });

        expect(useCanvasStore.getState().isDirty).toBe(true);
      });
    });

    describe('addNodes', () => {
      it('should add multiple nodes in one store update and return their IDs', () => {
        const { addNodes } = useCanvasStore.getState();

        let nodeIds: string[] = [];
        act(() => {
          nodeIds = addNodes([
            {
              id: 'batch-1',
              type: 'default',
              position: { x: 100, y: 100 },
              data: { label: 'First' },
            },
            {
              id: 'batch-2',
              type: 'default',
              position: { x: 360, y: 100 },
              data: { label: 'Second' },
            },
          ]);
        });

        const { nodes } = useCanvasStore.getState();
        expect(nodeIds).toEqual(['batch-1', 'batch-2']);
        expect(nodes).toEqual([
          expect.objectContaining({ id: 'batch-1', position: { x: 100, y: 100 } }),
          expect.objectContaining({ id: 'batch-2', position: { x: 360, y: 100 } }),
        ]);
        expect(useCanvasStore.getState().isDirty).toBe(true);
      });

      it('should push one batch history entry for multiple nodes', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const { addNodes } = useCanvasStore.getState();

        act(() => {
          addNodes([
            { id: 'batch-1', type: 'default', position: { x: 0, y: 0 }, data: {} },
            { id: 'batch-2', type: 'default', position: { x: 220, y: 0 }, data: {} },
          ]);
        });

        expect(mockHistoryStore.pushHistory).toHaveBeenCalledTimes(1);
        expect(mockHistoryStore.pushHistory).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'batch',
            data: expect.objectContaining({ affectedIds: ['batch-1', 'batch-2'] }),
          }),
        );
      });
    });

    describe('updateNode', () => {
      it('should update node properties', () => {
        const { addNode, updateNode } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode({
            type: 'default',
            position: { x: 0, y: 0 },
            data: { label: 'Original' },
          });
        });

        act(() => {
          updateNode(nodeId!, { data: { label: 'Updated' } });
        });

        const { nodes } = useCanvasStore.getState();
        expect(nodes[0].data.label).toBe('Updated');
      });
    });

    describe('deleteNode', () => {
      it('should delete node and connected edges', () => {
        const { addNode, addEdge, deleteNode } = useCanvasStore.getState();

        let nodeId1: string, nodeId2: string;
        act(() => {
          nodeId1 = addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} });
          nodeId2 = addNode({ type: 'default', position: { x: 100, y: 0 }, data: {} });
          addEdge({ source: nodeId1, target: nodeId2 });
        });

        expect(useCanvasStore.getState().edges).toHaveLength(1);

        act(() => {
          deleteNode(nodeId1!);
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(1);
        expect(state.edges).toHaveLength(0);
      });
    });

    describe('deleteNodes', () => {
      it('should delete multiple nodes at once', () => {
        const { addNode, deleteNodes } = useCanvasStore.getState();

        const nodeIds: string[] = [];
        act(() => {
          nodeIds.push(
            addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} }),
            addNode({ type: 'default', position: { x: 100, y: 0 }, data: {} }),
            addNode({ type: 'default', position: { x: 200, y: 0 }, data: {} }),
          );
        });

        expect(useCanvasStore.getState().nodes).toHaveLength(3);

        act(() => {
          deleteNodes([nodeIds[0], nodeIds[1]]);
        });

        expect(useCanvasStore.getState().nodes).toHaveLength(1);
      });

      it('should push batch history entry for multiple deletions', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const { addNode, deleteNodes } = useCanvasStore.getState();

        const nodeIds: string[] = [];
        act(() => {
          nodeIds.push(
            addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} }),
            addNode({ type: 'default', position: { x: 100, y: 0 }, data: {} }),
          );
        });

        vi.clearAllMocks();

        act(() => {
          deleteNodes(nodeIds);
        });

        expect(mockHistoryStore.pushHistory).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'batch',
            description: 'Deleted 2 nodes',
          }),
        );
      });
    });

    describe('duplicateNodes', () => {
      it('should duplicate nodes with offset position', () => {
        const { addNode, duplicateNodes } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode({
            type: 'default',
            position: { x: 100, y: 100 },
            data: { label: 'Original' },
          });
        });

        let newIds: string[];
        act(() => {
          newIds = duplicateNodes([nodeId!]);
        });

        const { nodes } = useCanvasStore.getState();
        expect(nodes).toHaveLength(2);

        const duplicatedNode = nodes.find((n) => n.id === newIds![0]);
        expect(duplicatedNode?.position.x).toBe(120); // 100 + 20 offset
        expect(duplicatedNode?.position.y).toBe(120);
      });
    });
  });

  describe('Edge Operations', () => {
    describe('addEdge', () => {
      it('should add an edge and return its ID', () => {
        const { addEdge } = useCanvasStore.getState();

        let edgeId: string;
        act(() => {
          edgeId = addEdge({
            source: 'node-1',
            target: 'node-2',
          });
        });

        const { edges } = useCanvasStore.getState();
        expect(edges).toHaveLength(1);
        expect(edges[0].source).toBe('node-1');
        expect(edges[0].target).toBe('node-2');
      });

      it('should push to history store (single recording)', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const { addEdge } = useCanvasStore.getState();

        vi.clearAllMocks();

        act(() => {
          addEdge({ source: 'node-1', target: 'node-2' });
        });

        expect(mockHistoryStore.pushHistory).toHaveBeenCalledTimes(1);
        expect(mockHistoryStore.pushHistory).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'edge:create',
          }),
        );
      });
    });

    describe('deleteEdges', () => {
      it('should delete multiple edges', () => {
        const { addEdge, deleteEdges } = useCanvasStore.getState();

        const edgeIds: string[] = [];
        act(() => {
          edgeIds.push(
            addEdge({ source: 'node-1', target: 'node-2' }),
            addEdge({ source: 'node-2', target: 'node-3' }),
          );
        });

        expect(useCanvasStore.getState().edges).toHaveLength(2);

        act(() => {
          deleteEdges(edgeIds);
        });

        expect(useCanvasStore.getState().edges).toHaveLength(0);
      });
    });
  });

  describe('Selection Operations', () => {
    describe('selectNodes', () => {
      it('should select nodes by ID', () => {
        const { addNode, selectNodes } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} });
        });

        act(() => {
          selectNodes([nodeId!]);
        });

        const { selectedNodeIds, nodes } = useCanvasStore.getState();
        expect(selectedNodeIds).toContain(nodeId!);
        expect(nodes.find((n) => n.id === nodeId)?.selected).toBe(true);
      });

      it('should append to selection when append=true', () => {
        const { addNode, selectNodes } = useCanvasStore.getState();

        const nodeIds: string[] = [];
        act(() => {
          nodeIds.push(
            addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} }),
            addNode({ type: 'default', position: { x: 100, y: 0 }, data: {} }),
          );
        });

        act(() => {
          selectNodes([nodeIds[0]]);
          selectNodes([nodeIds[1]], true);
        });

        const { selectedNodeIds } = useCanvasStore.getState();
        expect(selectedNodeIds).toHaveLength(2);
      });
    });

    describe('clearSelection', () => {
      it('should clear all selections', () => {
        const { addNode, selectNodes, clearSelection } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} });
          selectNodes([nodeId]);
        });

        expect(useCanvasStore.getState().selectedNodeIds).toHaveLength(1);

        act(() => {
          clearSelection();
        });

        const { selectedNodeIds, selectedEdgeIds } = useCanvasStore.getState();
        expect(selectedNodeIds).toHaveLength(0);
        expect(selectedEdgeIds).toHaveLength(0);
      });
    });

    describe('selectAll', () => {
      it('should select all nodes and edges', () => {
        const { addNode, addEdge, selectAll } = useCanvasStore.getState();

        act(() => {
          addNode({ type: 'default', position: { x: 0, y: 0 }, data: {} });
          addNode({ type: 'default', position: { x: 100, y: 0 }, data: {} });
          addEdge({ source: 'mock-id-1', target: 'mock-id-2' });
        });

        act(() => {
          selectAll();
        });

        const { selectedNodeIds, selectedEdgeIds, nodes, edges } = useCanvasStore.getState();
        expect(selectedNodeIds).toHaveLength(nodes.length);
        expect(selectedEdgeIds).toHaveLength(edges.length);
      });
    });
  });

  describe('History Operations (Unified)', () => {
    describe('undo', () => {
      it('should call historyStore.undo and apply entry', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const mockEntry = {
          type: 'node:create',
          data: {
            before: null,
            after: { id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} },
          },
        };

        mockHistoryStore.canUndo.mockReturnValue(true);
        mockHistoryStore.undo.mockReturnValue(mockEntry);
        mockHistoryStore.canRedo.mockReturnValue(true);

        const { undo, applyHistoryEntry } = useCanvasStore.getState();

        act(() => {
          undo();
        });

        expect(mockHistoryStore.undo).toHaveBeenCalled();
      });
    });

    describe('redo', () => {
      it('should call historyStore.redo and apply entry', () => {
        const mockHistoryStore = useHistoryStore.getState();
        const mockEntry = {
          type: 'node:create',
          data: {
            before: null,
            after: { id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} },
          },
        };

        mockHistoryStore.canRedo.mockReturnValue(true);
        mockHistoryStore.redo.mockReturnValue(mockEntry);
        mockHistoryStore.canUndo.mockReturnValue(true);

        const { redo } = useCanvasStore.getState();

        act(() => {
          redo();
        });

        expect(mockHistoryStore.redo).toHaveBeenCalled();
      });
    });
  });

  describe('Status Operations', () => {
    describe('setDirty', () => {
      it('should set dirty flag', () => {
        const { setDirty } = useCanvasStore.getState();

        act(() => {
          setDirty(true);
        });

        expect(useCanvasStore.getState().isDirty).toBe(true);

        act(() => {
          setDirty(false);
        });

        expect(useCanvasStore.getState().isDirty).toBe(false);
      });
    });

    describe('setLastSavedAt', () => {
      it('should set lastSavedAt and clear dirty flag', () => {
        const { setDirty, setLastSavedAt } = useCanvasStore.getState();

        act(() => {
          setDirty(true);
        });

        const timestamp = new Date().toISOString();
        act(() => {
          setLastSavedAt(timestamp);
        });

        const state = useCanvasStore.getState();
        expect(state.lastSavedAt).toBe(timestamp);
        expect(state.isDirty).toBe(false);
      });
    });
  });
});
