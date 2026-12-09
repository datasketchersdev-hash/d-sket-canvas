import { describe, it, expect, beforeEach } from 'vitest';
import { act } from 'react';
import { create } from 'zustand';

/**
 * Collaboration Store Types
 */
interface Participant {
  userId: string;
  name: string;
  email: string;
  avatar?: string;
  color: string;
  cursor?: { x: number; y: number };
  selectedNodeIds: string[];
  isActive: boolean;
  joinedAt: Date;
}

interface PendingOperation {
  id: string;
  type: 'node:create' | 'node:update' | 'node:delete' | 'edge:create' | 'edge:update' | 'edge:delete';
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
}

interface CollaborationState {
  // Connection state
  isConnected: boolean;
  isReconnecting: boolean;
  connectionError: string | null;

  // Participants
  participants: Participant[];
  currentUserId: string | null;

  // Cursors (separate for performance)
  remoteCursors: Map<string, { x: number; y: number; color: string; name: string }>;

  // Pending operations (for offline support)
  pendingOperations: PendingOperation[];

  // Sync state
  lastSyncVersion: number;
  isSyncing: boolean;
}

interface CollaborationActions {
  // Connection
  setConnected: (isConnected: boolean) => void;
  setReconnecting: (isReconnecting: boolean) => void;
  setConnectionError: (error: string | null) => void;
  setCurrentUserId: (userId: string) => void;

  // Participants
  addParticipant: (participant: Participant) => void;
  removeParticipant: (userId: string) => void;
  updateParticipantStatus: (userId: string, isActive: boolean) => void;
  setParticipants: (participants: Participant[]) => void;

  // Cursors
  updateCursor: (userId: string, x: number, y: number) => void;
  removeCursor: (userId: string) => void;
  clearStaleCursors: (maxAge: number) => void;

  // Pending operations
  queueOperation: (operation: Omit<PendingOperation, 'id' | 'timestamp' | 'retries'>) => void;
  removeOperation: (operationId: string) => void;
  flushOperations: () => PendingOperation[];
  clearOperations: () => void;

  // Sync
  setSyncVersion: (version: number) => void;
  setSyncing: (isSyncing: boolean) => void;

  // Reset
  reset: () => void;
}

// Mock collaboration store
const initialState: CollaborationState = {
  isConnected: false,
  isReconnecting: false,
  connectionError: null,
  participants: [],
  currentUserId: null,
  remoteCursors: new Map(),
  pendingOperations: [],
  lastSyncVersion: 0,
  isSyncing: false,
};

const useCollaborationStore = create<CollaborationState & CollaborationActions>()((set, get) => ({
  ...initialState,

  setConnected: (isConnected) =>
    set({ isConnected, connectionError: isConnected ? null : get().connectionError }),

  setReconnecting: (isReconnecting) => set({ isReconnecting }),

  setConnectionError: (error) => set({ connectionError: error }),

  setCurrentUserId: (userId) => set({ currentUserId: userId }),

  addParticipant: (participant) =>
    set((state) => {
      // Don't add duplicates
      if (state.participants.some((p) => p.userId === participant.userId)) {
        return state;
      }
      return { participants: [...state.participants, participant] };
    }),

  removeParticipant: (userId) =>
    set((state) => ({
      participants: state.participants.filter((p) => p.userId !== userId),
    })),

  updateParticipantStatus: (userId, isActive) =>
    set((state) => ({
      participants: state.participants.map((p) =>
        p.userId === userId ? { ...p, isActive } : p,
      ),
    })),

  setParticipants: (participants) => set({ participants }),

  updateCursor: (userId, x, y) =>
    set((state) => {
      const participant = state.participants.find((p) => p.userId === userId);
      const newCursors = new Map(state.remoteCursors);
      newCursors.set(userId, {
        x,
        y,
        color: participant?.color || '#888',
        name: participant?.name || 'Unknown',
      });
      return { remoteCursors: newCursors };
    }),

  removeCursor: (userId) =>
    set((state) => {
      const newCursors = new Map(state.remoteCursors);
      newCursors.delete(userId);
      return { remoteCursors: newCursors };
    }),

  clearStaleCursors: (maxAge) =>
    set((state) => {
      // In real implementation, would track cursor timestamps
      return state;
    }),

  queueOperation: (operation) =>
    set((state) => ({
      pendingOperations: [
        ...state.pendingOperations,
        {
          id: `op-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
          ...operation,
          timestamp: Date.now(),
          retries: 0,
        },
      ],
    })),

  removeOperation: (operationId) =>
    set((state) => ({
      pendingOperations: state.pendingOperations.filter((op) => op.id !== operationId),
    })),

  flushOperations: () => {
    const operations = get().pendingOperations;
    set({ pendingOperations: [] });
    return operations;
  },

  clearOperations: () => set({ pendingOperations: [] }),

  setSyncVersion: (version) => set({ lastSyncVersion: version }),

  setSyncing: (isSyncing) => set({ isSyncing }),

  reset: () => set(initialState),
}));

describe('collaborationStore', () => {
  beforeEach(() => {
    const store = useCollaborationStore.getState();
    store.reset();
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = useCollaborationStore.getState();

      expect(state.isConnected).toBe(false);
      expect(state.isReconnecting).toBe(false);
      expect(state.connectionError).toBeNull();
      expect(state.participants).toEqual([]);
      expect(state.currentUserId).toBeNull();
      expect(state.pendingOperations).toEqual([]);
      expect(state.lastSyncVersion).toBe(0);
    });
  });

  describe('Connection State', () => {
    it('should update connection status', () => {
      const { setConnected } = useCollaborationStore.getState();

      act(() => {
        setConnected(true);
      });

      expect(useCollaborationStore.getState().isConnected).toBe(true);
    });

    it('should clear error on successful connection', () => {
      const { setConnectionError, setConnected } = useCollaborationStore.getState();

      act(() => {
        setConnectionError('Previous error');
        setConnected(true);
      });

      expect(useCollaborationStore.getState().connectionError).toBeNull();
    });

    it('should track reconnecting state', () => {
      const { setReconnecting } = useCollaborationStore.getState();

      act(() => {
        setReconnecting(true);
      });

      expect(useCollaborationStore.getState().isReconnecting).toBe(true);
    });

    it('should store connection errors', () => {
      const { setConnectionError } = useCollaborationStore.getState();

      act(() => {
        setConnectionError('Connection refused');
      });

      expect(useCollaborationStore.getState().connectionError).toBe('Connection refused');
    });
  });

  describe('Participants', () => {
    const mockParticipant: Participant = {
      userId: 'user-123',
      name: 'Test User',
      email: 'test@example.com',
      color: '#FF6B6B',
      selectedNodeIds: [],
      isActive: true,
      joinedAt: new Date(),
    };

    describe('addParticipant', () => {
      it('should add participant', () => {
        const { addParticipant } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
        });

        const { participants } = useCollaborationStore.getState();
        expect(participants).toHaveLength(1);
        expect(participants[0].userId).toBe('user-123');
      });

      it('should not add duplicate participants', () => {
        const { addParticipant } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
          addParticipant(mockParticipant);
        });

        expect(useCollaborationStore.getState().participants).toHaveLength(1);
      });

      it('should add multiple different participants', () => {
        const { addParticipant } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
          addParticipant({ ...mockParticipant, userId: 'user-456', name: 'User 2' });
          addParticipant({ ...mockParticipant, userId: 'user-789', name: 'User 3' });
        });

        expect(useCollaborationStore.getState().participants).toHaveLength(3);
      });
    });

    describe('removeParticipant', () => {
      it('should remove participant', () => {
        const { addParticipant, removeParticipant } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
        });

        act(() => {
          removeParticipant('user-123');
        });

        expect(useCollaborationStore.getState().participants).toHaveLength(0);
      });

      it('should handle removing non-existent participant', () => {
        const { removeParticipant } = useCollaborationStore.getState();

        // Should not throw
        act(() => {
          removeParticipant('non-existent');
        });

        expect(useCollaborationStore.getState().participants).toHaveLength(0);
      });

      it('should only remove specified participant', () => {
        const { addParticipant, removeParticipant } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
          addParticipant({ ...mockParticipant, userId: 'user-456', name: 'User 2' });
        });

        act(() => {
          removeParticipant('user-123');
        });

        const { participants } = useCollaborationStore.getState();
        expect(participants).toHaveLength(1);
        expect(participants[0].userId).toBe('user-456');
      });
    });

    describe('updateParticipantStatus', () => {
      it('should update participant status', () => {
        const { addParticipant, updateParticipantStatus } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
        });

        act(() => {
          updateParticipantStatus('user-123', false);
        });

        const { participants } = useCollaborationStore.getState();
        expect(participants[0].isActive).toBe(false);
      });

      it('should not affect other participants', () => {
        const { addParticipant, updateParticipantStatus } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
          addParticipant({ ...mockParticipant, userId: 'user-456', name: 'User 2' });
        });

        act(() => {
          updateParticipantStatus('user-123', false);
        });

        const { participants } = useCollaborationStore.getState();
        expect(participants.find((p) => p.userId === 'user-456')?.isActive).toBe(true);
      });
    });

    describe('setParticipants', () => {
      it('should replace all participants', () => {
        const { addParticipant, setParticipants } = useCollaborationStore.getState();

        act(() => {
          addParticipant(mockParticipant);
        });

        const newParticipants = [
          { ...mockParticipant, userId: 'new-1' },
          { ...mockParticipant, userId: 'new-2' },
        ];

        act(() => {
          setParticipants(newParticipants);
        });

        const { participants } = useCollaborationStore.getState();
        expect(participants).toHaveLength(2);
        expect(participants[0].userId).toBe('new-1');
      });
    });
  });

  describe('Cursors', () => {
    const mockParticipant: Participant = {
      userId: 'user-123',
      name: 'Test User',
      email: 'test@example.com',
      color: '#FF6B6B',
      selectedNodeIds: [],
      isActive: true,
      joinedAt: new Date(),
    };

    beforeEach(() => {
      const { addParticipant } = useCollaborationStore.getState();
      act(() => {
        addParticipant(mockParticipant);
      });
    });

    describe('updateCursor', () => {
      it('should update cursor position', () => {
        const { updateCursor } = useCollaborationStore.getState();

        act(() => {
          updateCursor('user-123', 500, 300);
        });

        const { remoteCursors } = useCollaborationStore.getState();
        expect(remoteCursors.get('user-123')).toEqual({
          x: 500,
          y: 300,
          color: '#FF6B6B',
          name: 'Test User',
        });
      });

      it('should update cursor multiple times', () => {
        const { updateCursor } = useCollaborationStore.getState();

        act(() => {
          updateCursor('user-123', 100, 100);
          updateCursor('user-123', 200, 200);
          updateCursor('user-123', 300, 300);
        });

        const { remoteCursors } = useCollaborationStore.getState();
        expect(remoteCursors.get('user-123')).toEqual({
          x: 300,
          y: 300,
          color: '#FF6B6B',
          name: 'Test User',
        });
      });

      it('should handle cursor for unknown user', () => {
        const { updateCursor } = useCollaborationStore.getState();

        act(() => {
          updateCursor('unknown-user', 100, 100);
        });

        const { remoteCursors } = useCollaborationStore.getState();
        expect(remoteCursors.get('unknown-user')).toEqual({
          x: 100,
          y: 100,
          color: '#888',
          name: 'Unknown',
        });
      });
    });

    describe('removeCursor', () => {
      it('should remove stale cursors', () => {
        const { updateCursor, removeCursor } = useCollaborationStore.getState();

        act(() => {
          updateCursor('user-123', 100, 100);
        });

        act(() => {
          removeCursor('user-123');
        });

        const { remoteCursors } = useCollaborationStore.getState();
        expect(remoteCursors.has('user-123')).toBe(false);
      });
    });
  });

  describe('Pending Operations', () => {
    describe('queueOperation', () => {
      it('should queue operations when offline', () => {
        const { queueOperation } = useCollaborationStore.getState();

        act(() => {
          queueOperation({
            type: 'node:create',
            payload: { nodeId: 'node-1', x: 100, y: 100 },
          });
        });

        const { pendingOperations } = useCollaborationStore.getState();
        expect(pendingOperations).toHaveLength(1);
        expect(pendingOperations[0].type).toBe('node:create');
      });

      it('should assign unique IDs', () => {
        const { queueOperation } = useCollaborationStore.getState();

        act(() => {
          queueOperation({ type: 'node:create', payload: {} });
          queueOperation({ type: 'node:update', payload: {} });
        });

        const { pendingOperations } = useCollaborationStore.getState();
        expect(pendingOperations[0].id).not.toBe(pendingOperations[1].id);
      });

      it('should track timestamps', () => {
        const { queueOperation } = useCollaborationStore.getState();
        const before = Date.now();

        act(() => {
          queueOperation({ type: 'node:create', payload: {} });
        });

        const after = Date.now();
        const { pendingOperations } = useCollaborationStore.getState();
        expect(pendingOperations[0].timestamp).toBeGreaterThanOrEqual(before);
        expect(pendingOperations[0].timestamp).toBeLessThanOrEqual(after);
      });

      it('should initialize retries to 0', () => {
        const { queueOperation } = useCollaborationStore.getState();

        act(() => {
          queueOperation({ type: 'node:create', payload: {} });
        });

        const { pendingOperations } = useCollaborationStore.getState();
        expect(pendingOperations[0].retries).toBe(0);
      });
    });

    describe('flushOperations', () => {
      it('should flush queue on reconnect', () => {
        const { queueOperation, flushOperations } = useCollaborationStore.getState();

        act(() => {
          queueOperation({ type: 'node:create', payload: {} });
          queueOperation({ type: 'node:update', payload: {} });
        });

        let flushed: PendingOperation[] = [];
        act(() => {
          flushed = flushOperations();
        });

        expect(flushed).toHaveLength(2);
        expect(useCollaborationStore.getState().pendingOperations).toHaveLength(0);
      });

      it('should return empty array when no pending operations', () => {
        const { flushOperations } = useCollaborationStore.getState();

        let flushed: PendingOperation[] = [];
        act(() => {
          flushed = flushOperations();
        });

        expect(flushed).toHaveLength(0);
      });
    });

    describe('removeOperation', () => {
      it('should remove specific operation', () => {
        const { queueOperation, removeOperation } = useCollaborationStore.getState();

        act(() => {
          queueOperation({ type: 'node:create', payload: { nodeId: '1' } });
          queueOperation({ type: 'node:create', payload: { nodeId: '2' } });
        });

        const opId = useCollaborationStore.getState().pendingOperations[0].id;

        act(() => {
          removeOperation(opId);
        });

        expect(useCollaborationStore.getState().pendingOperations).toHaveLength(1);
      });
    });

    describe('clearOperations', () => {
      it('should clear all pending operations', () => {
        const { queueOperation, clearOperations } = useCollaborationStore.getState();

        act(() => {
          queueOperation({ type: 'node:create', payload: {} });
          queueOperation({ type: 'node:update', payload: {} });
          queueOperation({ type: 'node:delete', payload: {} });
        });

        act(() => {
          clearOperations();
        });

        expect(useCollaborationStore.getState().pendingOperations).toHaveLength(0);
      });
    });
  });

  describe('Sync State', () => {
    it('should update sync version', () => {
      const { setSyncVersion } = useCollaborationStore.getState();

      act(() => {
        setSyncVersion(42);
      });

      expect(useCollaborationStore.getState().lastSyncVersion).toBe(42);
    });

    it('should track syncing state', () => {
      const { setSyncing } = useCollaborationStore.getState();

      act(() => {
        setSyncing(true);
      });

      expect(useCollaborationStore.getState().isSyncing).toBe(true);
    });
  });

  describe('Reset', () => {
    it('should reset to initial state', () => {
      const state = useCollaborationStore.getState();

      act(() => {
        state.setConnected(true);
        state.addParticipant({
          userId: 'user-123',
          name: 'Test',
          email: 'test@test.com',
          color: '#FF6B6B',
          selectedNodeIds: [],
          isActive: true,
          joinedAt: new Date(),
        });
        state.queueOperation({ type: 'node:create', payload: {} });
        state.setSyncVersion(100);
      });

      act(() => {
        state.reset();
      });

      const resetState = useCollaborationStore.getState();
      expect(resetState.isConnected).toBe(false);
      expect(resetState.participants).toHaveLength(0);
      expect(resetState.pendingOperations).toHaveLength(0);
      expect(resetState.lastSyncVersion).toBe(0);
    });
  });
});
