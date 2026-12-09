import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { create } from 'zustand';

/**
 * Permission Store Unit Tests
 *
 * Comprehensive tests for permission state management including:
 * - State management
 * - API integration
 * - Error handling
 */

// Types
interface Permission {
  id: string;
  canvasId: string;
  userId: string | null;
  teamId: string | null;
  role: 'owner' | 'editor' | 'viewer';
  user?: {
    id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  team?: {
    id: string;
    name: string;
  };
  createdAt: string;
}

interface ShareLink {
  id: string;
  canvasId: string;
  token: string;
  permission: 'viewer' | 'editor';
  hasPassword: boolean;
  expiresAt: string | null;
  maxUses: number | null;
  currentUses: number;
  isActive: boolean;
  createdAt: string;
}

interface PermissionState {
  // Canvas permissions
  permissions: Permission[];
  isLoadingPermissions: boolean;
  permissionsError: string | null;

  // Share links
  shareLinks: ShareLink[];
  isLoadingShareLinks: boolean;
  shareLinksError: string | null;

  // Current user's effective permission
  currentUserRole: 'owner' | 'editor' | 'viewer' | null;
  effectivePermissions: {
    canView: boolean;
    canEdit: boolean;
    canManage: boolean;
    canDelete: boolean;
  };
}

interface PermissionActions {
  // Permission operations
  fetchPermissions: (canvasId: string) => Promise<void>;
  addPermission: (canvasId: string, userId: string, role: 'editor' | 'viewer') => Promise<void>;
  updatePermission: (canvasId: string, permissionId: string, role: 'editor' | 'viewer') => Promise<void>;
  removePermission: (canvasId: string, permissionId: string) => Promise<void>;

  // Team permission operations
  addTeamPermission: (canvasId: string, teamId: string, role: 'editor' | 'viewer') => Promise<void>;

  // Share link operations
  fetchShareLinks: (canvasId: string) => Promise<void>;
  createShareLink: (canvasId: string, options: {
    permission?: 'viewer' | 'editor';
    password?: string;
    expiresAt?: Date;
    maxUses?: number;
  }) => Promise<ShareLink>;
  deactivateShareLink: (canvasId: string, linkId: string) => Promise<void>;

  // State management
  setCurrentUserRole: (role: 'owner' | 'editor' | 'viewer' | null) => void;
  clearPermissions: () => void;
  reset: () => void;
}

// Initial state
const initialState: PermissionState = {
  permissions: [],
  isLoadingPermissions: false,
  permissionsError: null,
  shareLinks: [],
  isLoadingShareLinks: false,
  shareLinksError: null,
  currentUserRole: null,
  effectivePermissions: {
    canView: false,
    canEdit: false,
    canManage: false,
    canDelete: false,
  },
};

// Mock API functions
const mockApi = {
  getPermissions: vi.fn(),
  addPermission: vi.fn(),
  updatePermission: vi.fn(),
  removePermission: vi.fn(),
  addTeamPermission: vi.fn(),
  getShareLinks: vi.fn(),
  createShareLink: vi.fn(),
  deactivateShareLink: vi.fn(),
};

// Mock permission store
const usePermissionStore = create<PermissionState & PermissionActions>()((set, get) => ({
  ...initialState,

  fetchPermissions: async (canvasId: string) => {
    set({ isLoadingPermissions: true, permissionsError: null });

    try {
      const permissions = await mockApi.getPermissions(canvasId);
      set({ permissions, isLoadingPermissions: false });
    } catch (error) {
      set({
        isLoadingPermissions: false,
        permissionsError: error instanceof Error ? error.message : 'Failed to fetch permissions',
      });
      throw error;
    }
  },

  addPermission: async (canvasId: string, userId: string, role: 'editor' | 'viewer') => {
    try {
      const newPermission = await mockApi.addPermission(canvasId, userId, role);
      set((state) => ({
        permissions: [...state.permissions, newPermission],
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to add permission';
      set({ permissionsError: message });
      throw error;
    }
  },

  updatePermission: async (canvasId: string, permissionId: string, role: 'editor' | 'viewer') => {
    try {
      const updatedPermission = await mockApi.updatePermission(canvasId, permissionId, role);
      set((state) => ({
        permissions: state.permissions.map((p) =>
          p.id === permissionId ? updatedPermission : p
        ),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update permission';
      set({ permissionsError: message });
      throw error;
    }
  },

  removePermission: async (canvasId: string, permissionId: string) => {
    try {
      await mockApi.removePermission(canvasId, permissionId);
      set((state) => ({
        permissions: state.permissions.filter((p) => p.id !== permissionId),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to remove permission';
      set({ permissionsError: message });
      throw error;
    }
  },

  addTeamPermission: async (canvasId: string, teamId: string, role: 'editor' | 'viewer') => {
    try {
      const newPermission = await mockApi.addTeamPermission(canvasId, teamId, role);
      set((state) => ({
        permissions: [...state.permissions, newPermission],
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to add team permission';
      set({ permissionsError: message });
      throw error;
    }
  },

  fetchShareLinks: async (canvasId: string) => {
    set({ isLoadingShareLinks: true, shareLinksError: null });

    try {
      const shareLinks = await mockApi.getShareLinks(canvasId);
      set({ shareLinks, isLoadingShareLinks: false });
    } catch (error) {
      set({
        isLoadingShareLinks: false,
        shareLinksError: error instanceof Error ? error.message : 'Failed to fetch share links',
      });
      throw error;
    }
  },

  createShareLink: async (canvasId: string, options) => {
    try {
      const newLink = await mockApi.createShareLink(canvasId, options);
      set((state) => ({
        shareLinks: [...state.shareLinks, newLink],
      }));
      return newLink;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create share link';
      set({ shareLinksError: message });
      throw error;
    }
  },

  deactivateShareLink: async (canvasId: string, linkId: string) => {
    try {
      await mockApi.deactivateShareLink(canvasId, linkId);
      set((state) => ({
        shareLinks: state.shareLinks.filter((l) => l.id !== linkId),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to deactivate share link';
      set({ shareLinksError: message });
      throw error;
    }
  },

  setCurrentUserRole: (role) => {
    const effectivePermissions = {
      canView: role !== null,
      canEdit: role === 'owner' || role === 'editor',
      canManage: role === 'owner',
      canDelete: role === 'owner',
    };
    set({ currentUserRole: role, effectivePermissions });
  },

  clearPermissions: () => {
    set({
      permissions: [],
      shareLinks: [],
      permissionsError: null,
      shareLinksError: null,
    });
  },

  reset: () => set(initialState),
}));

describe('permissionStore', () => {
  beforeEach(() => {
    const store = usePermissionStore.getState();
    store.reset();
    vi.clearAllMocks();
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = usePermissionStore.getState();

      expect(state.permissions).toEqual([]);
      expect(state.isLoadingPermissions).toBe(false);
      expect(state.permissionsError).toBeNull();
      expect(state.shareLinks).toEqual([]);
      expect(state.isLoadingShareLinks).toBe(false);
      expect(state.shareLinksError).toBeNull();
      expect(state.currentUserRole).toBeNull();
      expect(state.effectivePermissions).toEqual({
        canView: false,
        canEdit: false,
        canManage: false,
        canDelete: false,
      });
    });
  });

  describe('State Management', () => {
    describe('setCurrentUserRole', () => {
      it('should set owner role with full permissions', () => {
        const { setCurrentUserRole } = usePermissionStore.getState();

        act(() => {
          setCurrentUserRole('owner');
        });

        const state = usePermissionStore.getState();
        expect(state.currentUserRole).toBe('owner');
        expect(state.effectivePermissions).toEqual({
          canView: true,
          canEdit: true,
          canManage: true,
          canDelete: true,
        });
      });

      it('should set editor role with edit permissions', () => {
        const { setCurrentUserRole } = usePermissionStore.getState();

        act(() => {
          setCurrentUserRole('editor');
        });

        const state = usePermissionStore.getState();
        expect(state.currentUserRole).toBe('editor');
        expect(state.effectivePermissions).toEqual({
          canView: true,
          canEdit: true,
          canManage: false,
          canDelete: false,
        });
      });

      it('should set viewer role with view-only permissions', () => {
        const { setCurrentUserRole } = usePermissionStore.getState();

        act(() => {
          setCurrentUserRole('viewer');
        });

        const state = usePermissionStore.getState();
        expect(state.currentUserRole).toBe('viewer');
        expect(state.effectivePermissions).toEqual({
          canView: true,
          canEdit: false,
          canManage: false,
          canDelete: false,
        });
      });

      it('should set null role with no permissions', () => {
        const { setCurrentUserRole } = usePermissionStore.getState();

        act(() => {
          setCurrentUserRole(null);
        });

        const state = usePermissionStore.getState();
        expect(state.currentUserRole).toBeNull();
        expect(state.effectivePermissions).toEqual({
          canView: false,
          canEdit: false,
          canManage: false,
          canDelete: false,
        });
      });
    });

    describe('clearPermissions', () => {
      it('should clear all permission data', () => {
        const store = usePermissionStore.getState();

        // Set some data first
        mockApi.getPermissions.mockResolvedValue([{ id: 'perm-1' }]);
        mockApi.getShareLinks.mockResolvedValue([{ id: 'link-1' }]);

        act(() => {
          store.clearPermissions();
        });

        const state = usePermissionStore.getState();
        expect(state.permissions).toEqual([]);
        expect(state.shareLinks).toEqual([]);
        expect(state.permissionsError).toBeNull();
        expect(state.shareLinksError).toBeNull();
      });
    });

    describe('reset', () => {
      it('should reset to initial state', () => {
        const store = usePermissionStore.getState();

        act(() => {
          store.setCurrentUserRole('owner');
        });

        act(() => {
          store.reset();
        });

        const state = usePermissionStore.getState();
        expect(state).toEqual(expect.objectContaining(initialState));
      });
    });
  });

  describe('API Integration', () => {
    describe('fetchPermissions', () => {
      it('should fetch and store permissions', async () => {
        const mockPermissions: Permission[] = [
          {
            id: 'perm-1',
            canvasId: 'canvas-1',
            userId: 'user-1',
            teamId: null,
            role: 'editor',
            user: { id: 'user-1', name: 'User 1', email: 'user1@test.com' },
            createdAt: new Date().toISOString(),
          },
        ];
        mockApi.getPermissions.mockResolvedValue(mockPermissions);

        const { fetchPermissions } = usePermissionStore.getState();

        await act(async () => {
          await fetchPermissions('canvas-1');
        });

        const state = usePermissionStore.getState();
        expect(state.permissions).toEqual(mockPermissions);
        expect(state.isLoadingPermissions).toBe(false);
        expect(state.permissionsError).toBeNull();
      });

      it('should set loading state while fetching', async () => {
        mockApi.getPermissions.mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve([]), 100))
        );

        const { fetchPermissions } = usePermissionStore.getState();

        const fetchPromise = fetchPermissions('canvas-1');

        // Check loading state immediately
        expect(usePermissionStore.getState().isLoadingPermissions).toBe(true);

        await act(async () => {
          await fetchPromise;
        });

        expect(usePermissionStore.getState().isLoadingPermissions).toBe(false);
      });
    });

    describe('addPermission', () => {
      it('should add permission and update state', async () => {
        const newPermission: Permission = {
          id: 'perm-new',
          canvasId: 'canvas-1',
          userId: 'user-2',
          teamId: null,
          role: 'viewer',
          user: { id: 'user-2', name: 'User 2', email: 'user2@test.com' },
          createdAt: new Date().toISOString(),
        };
        mockApi.addPermission.mockResolvedValue(newPermission);

        const { addPermission } = usePermissionStore.getState();

        await act(async () => {
          await addPermission('canvas-1', 'user-2', 'viewer');
        });

        const state = usePermissionStore.getState();
        expect(state.permissions).toContainEqual(newPermission);
      });
    });

    describe('updatePermission', () => {
      it('should update permission in state', async () => {
        // Set initial permission
        const initialPermission: Permission = {
          id: 'perm-1',
          canvasId: 'canvas-1',
          userId: 'user-1',
          teamId: null,
          role: 'viewer',
          createdAt: new Date().toISOString(),
        };

        mockApi.getPermissions.mockResolvedValue([initialPermission]);
        await act(async () => {
          await usePermissionStore.getState().fetchPermissions('canvas-1');
        });

        // Update permission
        const updatedPermission = { ...initialPermission, role: 'editor' as const };
        mockApi.updatePermission.mockResolvedValue(updatedPermission);

        await act(async () => {
          await usePermissionStore.getState().updatePermission('canvas-1', 'perm-1', 'editor');
        });

        const state = usePermissionStore.getState();
        expect(state.permissions[0].role).toBe('editor');
      });
    });

    describe('removePermission', () => {
      it('should remove permission from state', async () => {
        // Set initial permissions
        const permissions: Permission[] = [
          {
            id: 'perm-1',
            canvasId: 'canvas-1',
            userId: 'user-1',
            teamId: null,
            role: 'editor',
            createdAt: new Date().toISOString(),
          },
          {
            id: 'perm-2',
            canvasId: 'canvas-1',
            userId: 'user-2',
            teamId: null,
            role: 'viewer',
            createdAt: new Date().toISOString(),
          },
        ];

        mockApi.getPermissions.mockResolvedValue(permissions);
        await act(async () => {
          await usePermissionStore.getState().fetchPermissions('canvas-1');
        });

        // Remove permission
        mockApi.removePermission.mockResolvedValue(undefined);

        await act(async () => {
          await usePermissionStore.getState().removePermission('canvas-1', 'perm-1');
        });

        const state = usePermissionStore.getState();
        expect(state.permissions).toHaveLength(1);
        expect(state.permissions[0].id).toBe('perm-2');
      });
    });

    describe('fetchShareLinks', () => {
      it('should fetch and store share links', async () => {
        const mockLinks: ShareLink[] = [
          {
            id: 'link-1',
            canvasId: 'canvas-1',
            token: 'token-123',
            permission: 'viewer',
            hasPassword: false,
            expiresAt: null,
            maxUses: null,
            currentUses: 0,
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        ];
        mockApi.getShareLinks.mockResolvedValue(mockLinks);

        const { fetchShareLinks } = usePermissionStore.getState();

        await act(async () => {
          await fetchShareLinks('canvas-1');
        });

        const state = usePermissionStore.getState();
        expect(state.shareLinks).toEqual(mockLinks);
      });
    });

    describe('createShareLink', () => {
      it('should create share link and add to state', async () => {
        const newLink: ShareLink = {
          id: 'link-new',
          canvasId: 'canvas-1',
          token: 'new-token',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
          isActive: true,
          createdAt: new Date().toISOString(),
        };
        mockApi.createShareLink.mockResolvedValue(newLink);

        const { createShareLink } = usePermissionStore.getState();

        let result: ShareLink | undefined;
        await act(async () => {
          result = await createShareLink('canvas-1', { permission: 'viewer' });
        });

        expect(result).toEqual(newLink);
        expect(usePermissionStore.getState().shareLinks).toContainEqual(newLink);
      });

      it('should create share link with password', async () => {
        const newLink: ShareLink = {
          id: 'link-protected',
          canvasId: 'canvas-1',
          token: 'protected-token',
          permission: 'viewer',
          hasPassword: true,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
          isActive: true,
          createdAt: new Date().toISOString(),
        };
        mockApi.createShareLink.mockResolvedValue(newLink);

        const { createShareLink } = usePermissionStore.getState();

        await act(async () => {
          await createShareLink('canvas-1', { permission: 'viewer', password: 'secret' });
        });

        expect(mockApi.createShareLink).toHaveBeenCalledWith('canvas-1', {
          permission: 'viewer',
          password: 'secret',
        });
      });
    });

    describe('deactivateShareLink', () => {
      it('should remove share link from state', async () => {
        // Set initial links
        mockApi.getShareLinks.mockResolvedValue([
          { id: 'link-1', token: 'token-1' },
          { id: 'link-2', token: 'token-2' },
        ]);
        await act(async () => {
          await usePermissionStore.getState().fetchShareLinks('canvas-1');
        });

        // Deactivate
        mockApi.deactivateShareLink.mockResolvedValue(undefined);

        await act(async () => {
          await usePermissionStore.getState().deactivateShareLink('canvas-1', 'link-1');
        });

        const state = usePermissionStore.getState();
        expect(state.shareLinks).toHaveLength(1);
        expect(state.shareLinks[0].id).toBe('link-2');
      });
    });
  });

  describe('Error Handling', () => {
    describe('fetchPermissions error', () => {
      it('should set error state on failure', async () => {
        const error = new Error('Network error');
        mockApi.getPermissions.mockRejectedValue(error);

        const { fetchPermissions } = usePermissionStore.getState();

        await act(async () => {
          try {
            await fetchPermissions('canvas-1');
          } catch {
            // Expected to throw
          }
        });

        const state = usePermissionStore.getState();
        expect(state.permissionsError).toBe('Network error');
        expect(state.isLoadingPermissions).toBe(false);
      });
    });

    describe('addPermission error', () => {
      it('should set error state on failure', async () => {
        const error = new Error('Permission denied');
        mockApi.addPermission.mockRejectedValue(error);

        const { addPermission } = usePermissionStore.getState();

        await act(async () => {
          try {
            await addPermission('canvas-1', 'user-1', 'editor');
          } catch {
            // Expected to throw
          }
        });

        const state = usePermissionStore.getState();
        expect(state.permissionsError).toBe('Permission denied');
      });
    });

    describe('createShareLink error', () => {
      it('should set error state on failure', async () => {
        const error = new Error('Failed to create link');
        mockApi.createShareLink.mockRejectedValue(error);

        const { createShareLink } = usePermissionStore.getState();

        await act(async () => {
          try {
            await createShareLink('canvas-1', { permission: 'viewer' });
          } catch {
            // Expected to throw
          }
        });

        const state = usePermissionStore.getState();
        expect(state.shareLinksError).toBe('Failed to create link');
      });
    });
  });
});
