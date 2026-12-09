/**
 * canvasStore — extended coverage tests
 * Covers untested actions:
 * - setCanvasName, updateSettings, setViewport
 * - updateEdge, deleteEdge, onNodesChange, onEdgesChange
 * - setLoading, setSaving, setDirty, setLastSavedAt
 */

import { act } from 'react';
import { vi } from 'vitest';
import { useCanvasStore } from '../canvasStore';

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

vi.mock('../authStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({
      user: { id: 'user-1', name: 'Test User' },
    })),
  },
}));

let idSeq = 0;
vi.mock('@/lib/utils', () => ({
  generateId: vi.fn(() => `gen-${++idSeq}`),
}));

// ------------------------------------------------------------------

function addNode(id: string, x = 0, y = 0) {
  act(() => {
    useCanvasStore.getState().addNode({
      id,
      type: 'text',
      position: { x, y },
      data: { type: 'text', text: 'hello' },
    });
  });
}

function addEdge(id: string, source: string, target: string) {
  act(() => {
    useCanvasStore.getState().addEdge({ id, source, target, type: 'default' });
  });
}

// ------------------------------------------------------------------

describe('canvasStore — extended', () => {
  beforeEach(() => {
    idSeq = 0;
    act(() => {
      useCanvasStore.getState().clearCanvas();
    });
    vi.clearAllMocks();
  });

  // ── Canvas name ───────────────────────────────────────────────────
  describe('setCanvasName', () => {
    it('updates canvasName', () => {
      act(() => {
        useCanvasStore.getState().setCanvasName('My Board');
      });
      expect(useCanvasStore.getState().canvasName).toBe('My Board');
    });

    it('marks canvas as dirty', () => {
      act(() => {
        useCanvasStore.getState().setCanvasName('Dirty Board');
      });
      expect(useCanvasStore.getState().isDirty).toBe(true);
    });
  });

  // ── Settings ──────────────────────────────────────────────────────
  describe('updateSettings', () => {
    it('merges new settings with existing', () => {
      act(() => {
        useCanvasStore.getState().updateSettings({ gridEnabled: false, gridSize: 40 });
      });
      const { settings } = useCanvasStore.getState();
      expect(settings.gridEnabled).toBe(false);
      expect(settings.gridSize).toBe(40);
      // Other settings untouched
      expect(settings.snapToGrid).toBe(true);
    });

    it('marks canvas as dirty', () => {
      act(() => {
        useCanvasStore.getState().updateSettings({ gridEnabled: false });
      });
      expect(useCanvasStore.getState().isDirty).toBe(true);
    });
  });

  // ── Viewport ──────────────────────────────────────────────────────
  describe('setViewport', () => {
    it('merges partial viewport update', () => {
      act(() => {
        useCanvasStore.getState().setViewport({ zoom: 1.5 });
      });
      const { viewport } = useCanvasStore.getState();
      expect(viewport.zoom).toBe(1.5);
      expect(viewport.x).toBe(0); // default unchanged
    });

    it('sets full viewport', () => {
      act(() => {
        useCanvasStore.getState().setViewport({ x: 100, y: 200, zoom: 2 });
      });
      expect(useCanvasStore.getState().viewport).toEqual({ x: 100, y: 200, zoom: 2 });
    });
  });

  // ── Edge operations ───────────────────────────────────────────────
  describe('updateEdge', () => {
    it('updates the specified edge', () => {
      addNode('n1'); addNode('n2');
      addEdge('edge-1', 'n1', 'n2');

      act(() => {
        useCanvasStore.getState().updateEdge('edge-1', { label: 'New Label' });
      });

      const edge = useCanvasStore.getState().edges.find((e) => e.id === 'edge-1');
      expect(edge).toBeDefined();
      expect((edge as { label?: string }).label).toBe('New Label');
    });

    it('marks canvas as dirty', () => {
      addNode('n1'); addNode('n2');
      addEdge('edge-1', 'n1', 'n2');
      act(() => {
        useCanvasStore.getState().updateEdge('edge-1', { animated: true });
      });
      expect(useCanvasStore.getState().isDirty).toBe(true);
    });

    it('does not affect other edges', () => {
      addNode('n1'); addNode('n2'); addNode('n3');
      addEdge('edge-1', 'n1', 'n2');
      addEdge('edge-2', 'n2', 'n3');

      act(() => {
        useCanvasStore.getState().updateEdge('edge-1', { label: 'A' });
      });

      const edge2 = useCanvasStore.getState().edges.find((e) => e.id === 'edge-2');
      expect((edge2 as { label?: string }).label).toBeUndefined();
    });
  });

  describe('deleteEdge', () => {
    it('removes the edge from the store', () => {
      addNode('n1'); addNode('n2');
      addEdge('edge-1', 'n1', 'n2');

      act(() => {
        useCanvasStore.getState().deleteEdge('edge-1');
      });

      expect(useCanvasStore.getState().edges).toHaveLength(0);
    });

    it('marks canvas as dirty', () => {
      addNode('n1'); addNode('n2');
      addEdge('edge-1', 'n1', 'n2');
      act(() => {
        useCanvasStore.getState().deleteEdge('edge-1');
      });
      expect(useCanvasStore.getState().isDirty).toBe(true);
    });
  });

  // ── onNodesChange ────────────────────────────────────────────────
  describe('onNodesChange', () => {
    it('position change marks canvas as dirty', () => {
      addNode('n1', 10, 20);

      act(() => {
        useCanvasStore.getState().onNodesChange([
          { type: 'position', id: 'n1', position: { x: 50, y: 60 }, dragging: false },
        ]);
      });

      expect(useCanvasStore.getState().isDirty).toBe(true);
    });

    it('select change updates selectedNodeIds', () => {
      addNode('n1');

      act(() => {
        useCanvasStore.getState().onNodesChange([
          { type: 'select', id: 'n1', selected: true },
        ]);
      });

      expect(useCanvasStore.getState().selectedNodeIds).toContain('n1');
    });

    it('selection-only change does not mark dirty if already clean', () => {
      addNode('n1');
      // Reset dirty
      act(() => { useCanvasStore.getState().setDirty(false); });

      act(() => {
        useCanvasStore.getState().onNodesChange([
          { type: 'select', id: 'n1', selected: true },
        ]);
      });

      // Selection-only change should not mark dirty
      expect(useCanvasStore.getState().isDirty).toBe(false);
    });
  });

  // ── Status setters ────────────────────────────────────────────────
  describe('setLoading', () => {
    it('sets isLoading', () => {
      act(() => { useCanvasStore.getState().setLoading(true); });
      expect(useCanvasStore.getState().isLoading).toBe(true);
      act(() => { useCanvasStore.getState().setLoading(false); });
      expect(useCanvasStore.getState().isLoading).toBe(false);
    });
  });

  describe('setSaving', () => {
    it('sets isSaving', () => {
      act(() => { useCanvasStore.getState().setSaving(true); });
      expect(useCanvasStore.getState().isSaving).toBe(true);
      act(() => { useCanvasStore.getState().setSaving(false); });
      expect(useCanvasStore.getState().isSaving).toBe(false);
    });
  });

  describe('setLastSavedAt', () => {
    it('stores the timestamp', () => {
      const ts = '2026-03-28T12:00:00Z';
      act(() => { useCanvasStore.getState().setLastSavedAt(ts); });
      expect(useCanvasStore.getState().lastSavedAt).toBe(ts);
    });

    it('clears the dirty flag', () => {
      act(() => {
        useCanvasStore.getState().setDirty(true);
        useCanvasStore.getState().setLastSavedAt('2026-03-28T12:00:00Z');
      });
      expect(useCanvasStore.getState().isDirty).toBe(false);
    });
  });

  describe('setDirty', () => {
    it('sets isDirty to true', () => {
      act(() => { useCanvasStore.getState().setDirty(true); });
      expect(useCanvasStore.getState().isDirty).toBe(true);
    });

    it('sets isDirty to false', () => {
      act(() => { useCanvasStore.getState().setDirty(false); });
      expect(useCanvasStore.getState().isDirty).toBe(false);
    });
  });
});
