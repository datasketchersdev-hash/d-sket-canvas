import { describe, it, expect, beforeEach } from 'vitest';
import { act } from 'react';

import { useCanvasStore } from '@/store/canvasStore';
import type { CanvasNode, CanvasEdge, CanvasSettings } from '@/types';

/**
 * Canvas Store Unit Tests
 *
 * Comprehensive tests for canvas state management including:
 * - Node CRUD actions
 * - Edge CRUD actions
 * - Viewport actions
 * - Selection state
 * - Collaboration state
 * - History operations (undo/redo)
 */
describe('canvasStore', () => {
  // Reset store before each test
  beforeEach(() => {
    const store = useCanvasStore.getState();
    store.clearCanvas();
  });

  // Helper to create test node
  const createTestNode = (overrides: Partial<CanvasNode> = {}): Omit<CanvasNode, 'id'> & { id?: string } => ({
    type: 'default',
    position: { x: 100, y: 100 },
    data: {
      type: 'text',
      text: 'Test Node',
    },
    ...overrides,
  });

  // Helper to create test edge
  const createTestEdge = (source: string, target: string, overrides: Partial<CanvasEdge> = {}): Omit<CanvasEdge, 'id'> & { id?: string } => ({
    source,
    target,
    ...overrides,
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = useCanvasStore.getState();

      expect(state.canvasId).toBeNull();
      expect(state.canvasName).toBe('Untitled Canvas');
      expect(state.nodes).toEqual([]);
      expect(state.edges).toEqual([]);
      expect(state.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
      expect(state.selectedNodeIds).toEqual([]);
      expect(state.selectedEdgeIds).toEqual([]);
      expect(state.isLoading).toBe(false);
      expect(state.isSaving).toBe(false);
      expect(state.lastSavedAt).toBeNull();
    });
  });

  describe('Canvas Operations', () => {
    it('should set canvas data', () => {
      const { setCanvas } = useCanvasStore.getState();

      const nodes: CanvasNode[] = [
        { id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: { type: 'text' } },
      ];
      const edges: CanvasEdge[] = [];
      const viewport = { x: 100, y: 100, zoom: 1.5 };
      const settings: CanvasSettings = { gridEnabled: true, snapToGrid: false, gridSize: 20 };

      act(() => {
        setCanvas('canvas-123', 'My Canvas', nodes, edges, viewport, settings);
      });

      const state = useCanvasStore.getState();
      expect(state.canvasId).toBe('canvas-123');
      expect(state.canvasName).toBe('My Canvas');
      expect(state.nodes).toEqual(nodes);
      expect(state.edges).toEqual(edges);
      expect(state.viewport).toEqual(viewport);
      expect(state.settings.gridEnabled).toBe(true);
    });

    it('should clear canvas', () => {
      const { setCanvas, clearCanvas } = useCanvasStore.getState();

      // First set some data
      act(() => {
        setCanvas('canvas-123', 'My Canvas', [], [], { x: 0, y: 0, zoom: 1 }, {});
      });

      // Then clear
      act(() => {
        clearCanvas();
      });

      const state = useCanvasStore.getState();
      expect(state.canvasId).toBeNull();
      expect(state.canvasName).toBe('Untitled Canvas');
      expect(state.nodes).toEqual([]);
      expect(state.edges).toEqual([]);
    });

    it('should reset selection when setting canvas', () => {
      const { selectNodes, setCanvas } = useCanvasStore.getState();

      // Select some nodes
      act(() => {
        selectNodes(['node-1', 'node-2']);
      });

      // Set new canvas
      act(() => {
        setCanvas('canvas-new', 'New Canvas', [], [], { x: 0, y: 0, zoom: 1 }, {});
      });

      const state = useCanvasStore.getState();
      expect(state.selectedNodeIds).toEqual([]);
    });
  });

  describe('Node CRUD Operations', () => {
    describe('addNode', () => {
      it('should add a new node and return its id', () => {
        const { addNode } = useCanvasStore.getState();

        let nodeId: string;
        act(() => {
          nodeId = addNode(createTestNode());
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(1);
        expect(state.nodes[0].id).toBe(nodeId!);
        expect(state.nodes[0].data.text).toBe('Test Node');
      });

      it('should use provided id if specified', () => {
        const { addNode } = useCanvasStore.getState();

        act(() => {
          addNode(createTestNode({ id: 'custom-id' }));
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[0].id).toBe('custom-id');
      });

      it('should add multiple nodes', () => {
        const { addNode } = useCanvasStore.getState();

        act(() => {
          addNode(createTestNode({ data: { type: 'text', text: 'Node 1' } }));
          addNode(createTestNode({ data: { type: 'text', text: 'Node 2' } }));
          addNode(createTestNode({ data: { type: 'text', text: 'Node 3' } }));
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(3);
      });
    });

    describe('updateNode', () => {
      it('should update node properties', () => {
        const { addNode, updateNode } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: { type: 'text', text: 'Original' } });
        });

        act(() => {
          updateNode('node-1', { data: { type: 'text', text: 'Updated' } });
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[0].data.text).toBe('Updated');
      });

      it('should update node position', () => {
        const { addNode, updateNode } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: { type: 'text' } });
        });

        act(() => {
          updateNode('node-1', { position: { x: 200, y: 300 } });
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[0].position).toEqual({ x: 200, y: 300 });
      });

      it('should not affect other nodes', () => {
        const { addNode, updateNode } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: { type: 'text', text: 'Node 1' } });
          addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 100 }, data: { type: 'text', text: 'Node 2' } });
        });

        act(() => {
          updateNode('node-1', { data: { type: 'text', text: 'Updated' } });
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[1].data.text).toBe('Node 2');
      });

      it('should handle non-existent node gracefully', () => {
        const { updateNode } = useCanvasStore.getState();

        // Should not throw
        act(() => {
          updateNode('non-existent', { data: { type: 'text' } });
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(0);
      });
    });

    describe('deleteNodes', () => {
      it('should delete a single node', () => {
        const { addNode, deleteNodes } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
          addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
        });

        act(() => {
          deleteNodes(['node-1']);
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(1);
        expect(state.nodes[0].id).toBe('node-2');
      });

      it('should delete multiple nodes', () => {
        const { addNode, deleteNodes } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
          addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
          addNode({ id: 'node-3', type: 'default', position: { x: 200, y: 0 }, data: {} });
        });

        act(() => {
          deleteNodes(['node-1', 'node-3']);
        });

        const state = useCanvasStore.getState();
        expect(state.nodes).toHaveLength(1);
        expect(state.nodes[0].id).toBe('node-2');
      });

      it('should remove connected edges when deleting nodes', () => {
        const { addNode, addEdge, deleteNodes } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
          addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
          addNode({ id: 'node-3', type: 'default', position: { x: 200, y: 0 }, data: {} });
          addEdge({ source: 'node-1', target: 'node-2' });
          addEdge({ source: 'node-2', target: 'node-3' });
        });

        act(() => {
          deleteNodes(['node-2']);
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(0); // Both edges should be removed
      });

      it('should clear selection of deleted nodes', () => {
        const { addNode, selectNodes, deleteNodes } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
          addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
        });

        act(() => {
          selectNodes(['node-1', 'node-2']);
        });

        act(() => {
          deleteNodes(['node-1']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toEqual(['node-2']);
      });
    });

    describe('onNodesChange', () => {
      it('should apply position changes', () => {
        const { addNode, onNodesChange } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
        });

        act(() => {
          onNodesChange([
            {
              type: 'position',
              id: 'node-1',
              position: { x: 100, y: 200 },
            },
          ]);
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[0].position).toEqual({ x: 100, y: 200 });
      });

      it('should apply selection changes', () => {
        const { addNode, onNodesChange } = useCanvasStore.getState();

        act(() => {
          addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
        });

        act(() => {
          onNodesChange([
            {
              type: 'select',
              id: 'node-1',
              selected: true,
            },
          ]);
        });

        const state = useCanvasStore.getState();
        expect(state.nodes[0].selected).toBe(true);
      });
    });
  });

  describe('Edge CRUD Operations', () => {
    beforeEach(() => {
      const { addNode } = useCanvasStore.getState();
      act(() => {
        addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
        addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
        addNode({ id: 'node-3', type: 'default', position: { x: 200, y: 0 }, data: {} });
      });
    });

    describe('addEdge', () => {
      it('should add a new edge and return its id', () => {
        const { addEdge } = useCanvasStore.getState();

        let edgeId: string;
        act(() => {
          edgeId = addEdge(createTestEdge('node-1', 'node-2'));
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(1);
        expect(state.edges[0].id).toBe(edgeId!);
        expect(state.edges[0].source).toBe('node-1');
        expect(state.edges[0].target).toBe('node-2');
      });

      it('should use provided id if specified', () => {
        const { addEdge } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'custom-edge-id', source: 'node-1', target: 'node-2' });
        });

        const state = useCanvasStore.getState();
        expect(state.edges[0].id).toBe('custom-edge-id');
      });

      it('should add multiple edges', () => {
        const { addEdge } = useCanvasStore.getState();

        act(() => {
          addEdge(createTestEdge('node-1', 'node-2'));
          addEdge(createTestEdge('node-2', 'node-3'));
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(2);
      });
    });

    describe('updateEdge', () => {
      it('should update edge properties', () => {
        const { addEdge, updateEdge } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
        });

        act(() => {
          updateEdge('edge-1', { data: { label: 'Updated Label' } });
        });

        const state = useCanvasStore.getState();
        expect(state.edges[0]?.data?.label).toBe('Updated Label');
      });

      it('should update edge style', () => {
        const { addEdge, updateEdge } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
        });

        act(() => {
          updateEdge('edge-1', { animated: true });
        });

        const state = useCanvasStore.getState();
        expect(state.edges[0].animated).toBe(true);
      });

      it('should handle non-existent edge gracefully', () => {
        const { updateEdge } = useCanvasStore.getState();

        // Should not throw
        act(() => {
          updateEdge('non-existent', { animated: true });
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(0);
      });
    });

    describe('deleteEdges', () => {
      it('should delete a single edge', () => {
        const { addEdge, deleteEdges } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
          addEdge({ id: 'edge-2', source: 'node-2', target: 'node-3' });
        });

        act(() => {
          deleteEdges(['edge-1']);
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(1);
        expect(state.edges[0].id).toBe('edge-2');
      });

      it('should delete multiple edges', () => {
        const { addEdge, deleteEdges } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
          addEdge({ id: 'edge-2', source: 'node-2', target: 'node-3' });
          addEdge({ id: 'edge-3', source: 'node-1', target: 'node-3' });
        });

        act(() => {
          deleteEdges(['edge-1', 'edge-3']);
        });

        const state = useCanvasStore.getState();
        expect(state.edges).toHaveLength(1);
        expect(state.edges[0].id).toBe('edge-2');
      });

      it('should clear selection of deleted edges', () => {
        const { addEdge, selectEdges, deleteEdges } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
          addEdge({ id: 'edge-2', source: 'node-2', target: 'node-3' });
        });

        act(() => {
          selectEdges(['edge-1', 'edge-2']);
        });

        act(() => {
          deleteEdges(['edge-1']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedEdgeIds).toEqual(['edge-2']);
      });
    });

    describe('onEdgesChange', () => {
      it('should apply edge changes', () => {
        const { addEdge, onEdgesChange } = useCanvasStore.getState();

        act(() => {
          addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
        });

        act(() => {
          onEdgesChange([
            {
              type: 'select',
              id: 'edge-1',
              selected: true,
            },
          ]);
        });

        const state = useCanvasStore.getState();
        expect(state.edges[0].selected).toBe(true);
      });
    });
  });

  describe('Viewport Operations', () => {
    it('should set viewport position', () => {
      const { setViewport } = useCanvasStore.getState();

      act(() => {
        setViewport({ x: 100, y: 200 });
      });

      const state = useCanvasStore.getState();
      expect(state.viewport.x).toBe(100);
      expect(state.viewport.y).toBe(200);
    });

    it('should set viewport zoom', () => {
      const { setViewport } = useCanvasStore.getState();

      act(() => {
        setViewport({ zoom: 2 });
      });

      const state = useCanvasStore.getState();
      expect(state.viewport.zoom).toBe(2);
    });

    it('should merge viewport updates', () => {
      const { setViewport } = useCanvasStore.getState();

      act(() => {
        setViewport({ x: 100 });
      });

      act(() => {
        setViewport({ y: 200 });
      });

      const state = useCanvasStore.getState();
      expect(state.viewport).toEqual({ x: 100, y: 200, zoom: 1 });
    });
  });

  describe('Selection Operations', () => {
    beforeEach(() => {
      const { addNode, addEdge } = useCanvasStore.getState();
      act(() => {
        addNode({ id: 'node-1', type: 'default', position: { x: 0, y: 0 }, data: {} });
        addNode({ id: 'node-2', type: 'default', position: { x: 100, y: 0 }, data: {} });
        addNode({ id: 'node-3', type: 'default', position: { x: 200, y: 0 }, data: {} });
        addEdge({ id: 'edge-1', source: 'node-1', target: 'node-2' });
        addEdge({ id: 'edge-2', source: 'node-2', target: 'node-3' });
      });
    });

    describe('selectNodes', () => {
      it('should select nodes', () => {
        const { selectNodes } = useCanvasStore.getState();

        act(() => {
          selectNodes(['node-1', 'node-2']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toEqual(['node-1', 'node-2']);
      });

      it('should replace selection by default', () => {
        const { selectNodes } = useCanvasStore.getState();

        act(() => {
          selectNodes(['node-1']);
        });

        act(() => {
          selectNodes(['node-2']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toEqual(['node-2']);
      });

      it('should append to selection when append is true', () => {
        const { selectNodes } = useCanvasStore.getState();

        act(() => {
          selectNodes(['node-1']);
        });

        act(() => {
          selectNodes(['node-2'], true);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toContain('node-1');
        expect(state.selectedNodeIds).toContain('node-2');
      });

      it('should not duplicate when appending same node', () => {
        const { selectNodes } = useCanvasStore.getState();

        act(() => {
          selectNodes(['node-1']);
        });

        act(() => {
          selectNodes(['node-1'], true);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toEqual(['node-1']);
      });
    });

    describe('selectEdges', () => {
      it('should select edges', () => {
        const { selectEdges } = useCanvasStore.getState();

        act(() => {
          selectEdges(['edge-1', 'edge-2']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedEdgeIds).toEqual(['edge-1', 'edge-2']);
      });

      it('should replace selection by default', () => {
        const { selectEdges } = useCanvasStore.getState();

        act(() => {
          selectEdges(['edge-1']);
        });

        act(() => {
          selectEdges(['edge-2']);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedEdgeIds).toEqual(['edge-2']);
      });

      it('should append to selection when append is true', () => {
        const { selectEdges } = useCanvasStore.getState();

        act(() => {
          selectEdges(['edge-1']);
        });

        act(() => {
          selectEdges(['edge-2'], true);
        });

        const state = useCanvasStore.getState();
        expect(state.selectedEdgeIds).toContain('edge-1');
        expect(state.selectedEdgeIds).toContain('edge-2');
      });
    });

    describe('clearSelection', () => {
      it('should clear all selections', () => {
        const { selectNodes, selectEdges, clearSelection } = useCanvasStore.getState();

        act(() => {
          selectNodes(['node-1', 'node-2']);
          selectEdges(['edge-1']);
        });

        act(() => {
          clearSelection();
        });

        const state = useCanvasStore.getState();
        expect(state.selectedNodeIds).toEqual([]);
        expect(state.selectedEdgeIds).toEqual([]);
      });
    });
  });

  describe('Settings Operations', () => {
    it('should update settings', () => {
      const { updateSettings } = useCanvasStore.getState();

      act(() => {
        updateSettings({ gridEnabled: false, snapToGrid: true });
      });

      const state = useCanvasStore.getState();
      expect(state.settings.gridEnabled).toBe(false);
      expect(state.settings.snapToGrid).toBe(true);
    });

    it('should merge settings updates', () => {
      const { updateSettings } = useCanvasStore.getState();

      act(() => {
        updateSettings({ gridEnabled: false });
      });

      act(() => {
        updateSettings({ snapToGrid: true });
      });

      const state = useCanvasStore.getState();
      expect(state.settings.gridEnabled).toBe(false);
      expect(state.settings.snapToGrid).toBe(true);
    });
  });

  describe('Status Operations', () => {
    it('should set loading state', () => {
      const { setLoading } = useCanvasStore.getState();

      act(() => {
        setLoading(true);
      });

      const state = useCanvasStore.getState();
      expect(state.isLoading).toBe(true);
    });

    it('should set saving state', () => {
      const { setSaving } = useCanvasStore.getState();

      act(() => {
        setSaving(true);
      });

      const state = useCanvasStore.getState();
      expect(state.isSaving).toBe(true);
    });

    it('should set last saved timestamp', () => {
      const { setLastSavedAt } = useCanvasStore.getState();
      const timestamp = new Date().toISOString();

      act(() => {
        setLastSavedAt(timestamp);
      });

      const state = useCanvasStore.getState();
      expect(state.lastSavedAt).toBe(timestamp);
    });
  });

  describe('History Operations (Undo/Redo)', () => {
    it('should have undo method', () => {
      const { undo } = useCanvasStore.getState();
      expect(typeof undo).toBe('function');
    });

    it('should have redo method', () => {
      const { redo } = useCanvasStore.getState();
      expect(typeof redo).toBe('function');
    });

    it('should track canUndo state', () => {
      const state = useCanvasStore.getState();
      expect(typeof state.canUndo).toBe('boolean');
    });

    it('should track canRedo state', () => {
      const state = useCanvasStore.getState();
      expect(typeof state.canRedo).toBe('boolean');
    });
  });

  describe('Selector Hooks', () => {
    it('should have useCanvasNodes selector', async () => {
      const { useCanvasNodes } = await import('@/store/canvasStore');
      expect(typeof useCanvasNodes).toBe('function');
    });

    it('should have useCanvasEdges selector', async () => {
      const { useCanvasEdges } = await import('@/store/canvasStore');
      expect(typeof useCanvasEdges).toBe('function');
    });

    it('should have useCanvasViewport selector', async () => {
      const { useCanvasViewport } = await import('@/store/canvasStore');
      expect(typeof useCanvasViewport).toBe('function');
    });

    it('should have useCanvasSettings selector', async () => {
      const { useCanvasSettings } = await import('@/store/canvasStore');
      expect(typeof useCanvasSettings).toBe('function');
    });

    it('should have useSelectedNodeIds selector', async () => {
      const { useSelectedNodeIds } = await import('@/store/selectionStore');
      expect(typeof useSelectedNodeIds).toBe('function');
    });

  });
});
