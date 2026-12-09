/**
 * updateNode — stale-snapshot AI self-invalidation fix (#1122)
 *
 * Scenarios:
 * 1. AI write (source:'ai') does NOT stamp _editedAt → next round won't self-skip
 * 2. User write (default / source:'user') DOES stamp _editedAt → user edits are protected
 * 3. AI round N → N+1: node modified by AI in round N is NOT dropped in round N+1
 * 4. User-edited node IS protected (skipped) when snapshotTakenAt < _editedAt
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
      clearHistory: vi.fn(),
      canUndo: vi.fn().mockReturnValue(false),
      canRedo: vi.fn().mockReturnValue(false),
      incrementVersion: vi.fn().mockReturnValue(1),
    })),
    subscribe: vi.fn(() => vi.fn()),
  },
}));

vi.mock('../authStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({ user: { id: 'u1', name: 'Tester' } })),
  },
}));

let seq = 0;
vi.mock('@/lib/utils', () => ({
  generateId: vi.fn(() => `id-${++seq}`),
}));

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

function makeNode(id: string) {
  return {
    id,
    type: 'text' as const,
    position: { x: 0, y: 0 },
    data: { type: 'text' as const, label: 'initial' },
  };
}

function getNodeData(id: string) {
  return useCanvasStore.getState().nodes.find((n) => n.id === id)?.data ?? null;
}

// ------------------------------------------------------------------
// Tests
// ------------------------------------------------------------------

describe('updateNode — stale-snapshot AI fix (#1122)', () => {
  beforeEach(() => {
    act(() => {
      const { clearCanvas, clearHistory } = useCanvasStore.getState();
      clearCanvas();
      clearHistory();
    });
    vi.clearAllMocks();
  });

  describe('source flag on _editedAt', () => {
    it('default (user) write stamps _editedAt', () => {
      act(() => { useCanvasStore.getState().addNode(makeNode('n1')); });

      const before = Date.now();
      act(() => { useCanvasStore.getState().updateNode('n1', { data: { type: 'text', label: 'user edit' } }); });
      const after = Date.now();

      const data = getNodeData('n1');
      expect(data?._editedAt).toBeGreaterThanOrEqual(before);
      expect(data?._editedAt).toBeLessThanOrEqual(after);
    });

    it('source:user write stamps _editedAt', () => {
      act(() => { useCanvasStore.getState().addNode(makeNode('n2')); });

      const before = Date.now();
      act(() => {
        useCanvasStore.getState().updateNode('n2', { data: { type: 'text', label: 'user2' } }, { source: 'user' });
      });
      const after = Date.now();

      const data = getNodeData('n2');
      expect(data?._editedAt).toBeGreaterThanOrEqual(before);
      expect(data?._editedAt).toBeLessThanOrEqual(after);
    });

    it('source:ai write does NOT stamp _editedAt', () => {
      act(() => { useCanvasStore.getState().addNode(makeNode('n3')); });

      // Capture _editedAt before AI write (should be undefined / 0)
      const dataBefore = getNodeData('n3');
      const editedAtBefore = dataBefore?._editedAt;

      act(() => {
        useCanvasStore.getState().updateNode('n3', { data: { type: 'text', label: 'ai edit' } }, { source: 'ai' });
      });

      const data = getNodeData('n3');
      expect(data?._editedAt).toBe(editedAtBefore); // unchanged
    });

    it('source:ai write stamps _aiEditedAt', () => {
      act(() => { useCanvasStore.getState().addNode(makeNode('n4')); });

      const before = Date.now();
      act(() => {
        useCanvasStore.getState().updateNode('n4', { data: { type: 'text', label: 'ai edit' } }, { source: 'ai' });
      });
      const after = Date.now();

      const data = getNodeData('n4');
      expect(data?._aiEditedAt).toBeGreaterThanOrEqual(before);
      expect(data?._aiEditedAt).toBeLessThanOrEqual(after);
    });
  });

  describe('AI round N → N+1 self-skip scenario', () => {
    it('node modified by AI in round N is NOT stale-skipped in round N+1', () => {
      act(() => { useCanvasStore.getState().addNode(makeNode('nodeA')); });

      // Simulate round N: snapshot taken, AI applies modification
      const snapshotN = Date.now();
      act(() => {
        useCanvasStore.getState().updateNode(
          'nodeA',
          { data: { type: 'text', label: 'round N result' } },
          { source: 'ai' },
        );
      });

      // Round N+1: snapshot taken AFTER round N results arrive
      const snapshotN1 = Date.now();

      // Stale check: nodeUpdatedAt (_editedAt) > snapshotN1 ?
      // With fix: _editedAt is NOT set by AI write → check is false → node is NOT skipped
      const data = getNodeData('nodeA');
      const nodeEditedAt = Number(data?._editedAt) || 0;

      expect(nodeEditedAt).toBeLessThanOrEqual(snapshotN);  // _editedAt not bumped by AI
      expect(nodeEditedAt).toBeLessThanOrEqual(snapshotN1);  // would NOT be skipped
    });

    it('user-edited node IS protected: _editedAt > snapshotTakenAt → skip', () => {
      vi.useFakeTimers();
      try {
        act(() => { useCanvasStore.getState().addNode(makeNode('nodeB')); });

        const snapshotTs = Date.now();

        // Advance clock so the user edit's _editedAt is strictly after the snapshot
        vi.advanceTimersByTime(10);

        // User edits AFTER snapshot (simulates real race: user types while AI is running)
        act(() => {
          useCanvasStore.getState().updateNode(
            'nodeB',
            { data: { type: 'text', label: 'user typed this' } },
            // default source: 'user'
          );
        });

        const data = getNodeData('nodeB');
        const nodeEditedAt = Number(data?._editedAt) || 0;

        // _editedAt is after snapshotTs → the stale-skip check would fire (protecting user edit)
        expect(nodeEditedAt).toBeGreaterThan(snapshotTs);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
