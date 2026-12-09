/**
 * Folder Store
 * Manages folder tree state with Zustand
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import type {
  Folder,
  FolderTreeNode,
  CreateFolderDto,
  UpdateFolderDto,
  CanvasSummary,
} from '@/types';
// PERF-001: 직접 파일 경로 import
import { folderApi } from '@/lib/api/folder';
// EPIC #1312 C: tree pure mutators는 lib/folder로 분리
import {
  findFolderNode,
  updateFolderNode,
  removeFolderNode,
  addFolderNode,
  addCanvasToFolder,
  removeCanvasFromFolder,
  getAllFolderIds,
  searchInTree,
} from '@/lib/folder/tree-ops';

// ============================================================================
// Types
// ============================================================================

interface FolderState {
  // State
  tree: FolderTreeNode[];
  expandedFolders: Set<string>;
  selectedFolderId: string | null;
  selectedCanvasId: string | null;
  searchQuery: string;
  searchResults: Folder[];
  isLoading: boolean;
  error: string | null;
  currentWorkspaceId: string | null;
}

interface FolderActions {
  // Data fetching
  fetchTree: (workspaceId: string) => Promise<void>;

  // CRUD operations
  createFolder: (workspaceId: string, dto: CreateFolderDto) => Promise<Folder>;
  updateFolder: (folderId: string, dto: UpdateFolderDto) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  // Tree navigation
  toggleExpanded: (folderId: string) => void;
  expandFolder: (folderId: string) => void;
  collapseFolder: (folderId: string) => void;
  expandAll: () => void;
  collapseAll: () => void;

  // Selection
  setSelectedFolder: (folderId: string | null) => void;
  setSelectedCanvas: (canvasId: string | null) => void;

  // Move operations
  moveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  moveCanvas: (canvasId: string, targetFolderId: string | null) => Promise<void>;
  reorderItem: (
    itemId: string,
    type: 'folder' | 'canvas',
    newPosition: number
  ) => Promise<void>;

  // Search
  search: (query: string) => void;
  clearSearch: () => void;

  // Local tree updates (optimistic)
  addFolderToTree: (folder: Folder, parentId: string | null) => void;
  updateFolderInTree: (folderId: string, updates: Partial<Folder>) => void;
  removeFolderFromTree: (folderId: string) => void;
  addCanvasToTree: (canvas: CanvasSummary, folderId: string | null) => void;
  removeCanvasFromTree: (canvasId: string) => void;

  // Reset
  reset: () => void;
  setError: (error: string | null) => void;
}

// ============================================================================
// Initial State
// ============================================================================

const initialState: FolderState = {
  tree: [],
  expandedFolders: new Set<string>(),
  selectedFolderId: null,
  selectedCanvasId: null,
  searchQuery: '',
  searchResults: [],
  isLoading: false,
  error: null,
  currentWorkspaceId: null,
};

// Tree mutators(findFolderNode/updateFolderNode/removeFolderNode/addFolderNode/
// addCanvasToFolder/removeCanvasFromFolder/getAllFolderIds/searchInTree)는
// `@/lib/folder/tree-ops`로 분리됨 (#1312 C).

// ============================================================================
// Store
// ============================================================================

export const useFolderStore = create<FolderState & FolderActions>()(
  devtools(
    (set, get) => ({
      ...initialState,

      /**
       * Fetch folder tree for a workspace
       */
      fetchTree: async (workspaceId: string) => {
        set({ isLoading: true, error: null, currentWorkspaceId: workspaceId }, false, 'fetchTree/pending');

        try {
          const tree = await folderApi.getFolderTree(workspaceId);
          set(
            {
              tree,
              isLoading: false,
              error: null,
            },
            false,
            'fetchTree/fulfilled'
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to fetch folder tree';
          set(
            { isLoading: false, error: message },
            false,
            'fetchTree/rejected'
          );
        }
      },

      /**
       * Create a new folder
       */
      createFolder: async (workspaceId: string, dto: CreateFolderDto) => {
        set({ isLoading: true, error: null }, false, 'createFolder/pending');

        try {
          const folder = await folderApi.createFolder(workspaceId, dto);

          // Optimistically add to tree
          const state = get();
          const newTree = addFolderNode(state.tree, folder, dto.parentId || null);

          // If created in a folder, expand that folder
          const newExpanded = new Set(state.expandedFolders);
          if (dto.parentId) {
            newExpanded.add(dto.parentId);
          }

          set(
            {
              tree: newTree,
              expandedFolders: newExpanded,
              isLoading: false,
              error: null,
            },
            false,
            'createFolder/fulfilled'
          );

          return folder;
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to create folder';
          set(
            { isLoading: false, error: message },
            false,
            'createFolder/rejected'
          );
          throw error;
        }
      },

      /**
       * Update a folder
       */
      updateFolder: async (folderId: string, dto: UpdateFolderDto) => {
        set({ error: null }, false, 'updateFolder/pending');

        try {
          const folder = await folderApi.updateFolder(folderId, dto);

          // Update in tree
          const state = get();
          const newTree = updateFolderNode(state.tree, folderId, folder);

          set(
            { tree: newTree, error: null },
            false,
            'updateFolder/fulfilled'
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to update folder';
          set(
            { error: message },
            false,
            'updateFolder/rejected'
          );
          throw error;
        }
      },

      /**
       * Delete a folder
       */
      deleteFolder: async (folderId: string) => {
        set({ error: null }, false, 'deleteFolder/pending');

        try {
          await folderApi.deleteFolder(folderId);

          // Remove from tree
          const state = get();
          const newTree = removeFolderNode(state.tree, folderId);

          // Remove from expanded set
          const newExpanded = new Set(state.expandedFolders);
          newExpanded.delete(folderId);

          // Clear selection if deleted folder was selected
          const newSelectedFolderId =
            state.selectedFolderId === folderId ? null : state.selectedFolderId;

          set(
            {
              tree: newTree,
              expandedFolders: newExpanded,
              selectedFolderId: newSelectedFolderId,
              error: null,
            },
            false,
            'deleteFolder/fulfilled'
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to delete folder';
          set(
            { error: message },
            false,
            'deleteFolder/rejected'
          );
          throw error;
        }
      },

      /**
       * Toggle folder expanded state
       */
      toggleExpanded: (folderId: string) => {
        const state = get();
        const newExpanded = new Set(state.expandedFolders);

        if (newExpanded.has(folderId)) {
          newExpanded.delete(folderId);
        } else {
          newExpanded.add(folderId);
        }

        set(
          { expandedFolders: newExpanded },
          false,
          'toggleExpanded'
        );
      },

      /**
       * Expand a specific folder
       */
      expandFolder: (folderId: string) => {
        const state = get();
        // #1001: early return — avoid new Set reference when already expanded (render loop guard)
        if (state.expandedFolders.has(folderId)) return;
        set(
          { expandedFolders: new Set(state.expandedFolders).add(folderId) },
          false,
          'expandFolder'
        );
      },

      /**
       * Collapse a specific folder
       */
      collapseFolder: (folderId: string) => {
        const state = get();
        // #1001: early return — avoid new Set reference when already collapsed (render loop guard)
        if (!state.expandedFolders.has(folderId)) return;
        const next = new Set(state.expandedFolders);
        next.delete(folderId);
        set(
          { expandedFolders: next },
          false,
          'collapseFolder'
        );
      },

      /**
       * Expand all folders
       */
      expandAll: () => {
        const state = get();
        const allIds = getAllFolderIds(state.tree);
        set(
          { expandedFolders: new Set(allIds) },
          false,
          'expandAll'
        );
      },

      /**
       * Collapse all folders
       */
      collapseAll: () => {
        set(
          { expandedFolders: new Set() },
          false,
          'collapseAll'
        );
      },

      /**
       * Set selected folder
       */
      setSelectedFolder: (folderId: string | null) => {
        set(
          { selectedFolderId: folderId, selectedCanvasId: null },
          false,
          'setSelectedFolder'
        );
      },

      /**
       * Set selected canvas
       */
      setSelectedCanvas: (canvasId: string | null) => {
        set(
          { selectedCanvasId: canvasId, selectedFolderId: null },
          false,
          'setSelectedCanvas'
        );
      },

      /**
       * Move a folder to a new parent
       */
      moveFolder: async (folderId: string, targetParentId: string | null) => {
        set({ error: null }, false, 'moveFolder/pending');

        try {
          await folderApi.moveFolder(folderId, { targetParentId });

          // Refetch tree to get updated structure
          const state = get();
          if (state.currentWorkspaceId) {
            await get().fetchTree(state.currentWorkspaceId);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to move folder';
          set(
            { error: message },
            false,
            'moveFolder/rejected'
          );
          throw error;
        }
      },

      /**
       * Move a canvas to a folder
       */
      moveCanvas: async (canvasId: string, targetFolderId: string | null) => {
        set({ error: null }, false, 'moveCanvas/pending');

        try {
          await folderApi.moveCanvasToFolder(canvasId, targetFolderId);

          // Refetch tree to get updated structure
          const state = get();
          if (state.currentWorkspaceId) {
            await get().fetchTree(state.currentWorkspaceId);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to move canvas';
          set(
            { error: message },
            false,
            'moveCanvas/rejected'
          );
          throw error;
        }
      },

      /**
       * Reorder an item within its parent
       */
      reorderItem: async (
        itemId: string,
        type: 'folder' | 'canvas',
        newPosition: number
      ) => {
        set({ error: null }, false, 'reorderItem/pending');

        try {
          if (type === 'folder') {
            await folderApi.reorderFolder(itemId, newPosition);
          } else {
            await folderApi.reorderCanvas(itemId, newPosition);
          }

          // Refetch tree to get updated order
          const state = get();
          if (state.currentWorkspaceId) {
            await get().fetchTree(state.currentWorkspaceId);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to reorder item';
          set(
            { error: message },
            false,
            'reorderItem/rejected'
          );
          throw error;
        }
      },

      /**
       * Search folders
       */
      search: (query: string) => {
        const state = get();
        const searchResults = query ? searchInTree(state.tree, query) : [];

        set(
          { searchQuery: query, searchResults },
          false,
          'search'
        );
      },

      /**
       * Clear search
       */
      clearSearch: () => {
        set(
          { searchQuery: '', searchResults: [] },
          false,
          'clearSearch'
        );
      },

      /**
       * Add folder to tree (local update)
       */
      addFolderToTree: (folder: Folder, parentId: string | null) => {
        const state = get();
        const newTree = addFolderNode(state.tree, folder, parentId);
        set(
          { tree: newTree },
          false,
          'addFolderToTree'
        );
      },

      /**
       * Update folder in tree (local update)
       */
      updateFolderInTree: (folderId: string, updates: Partial<Folder>) => {
        const state = get();
        const newTree = updateFolderNode(state.tree, folderId, updates);
        set(
          { tree: newTree },
          false,
          'updateFolderInTree'
        );
      },

      /**
       * Remove folder from tree (local update)
       */
      removeFolderFromTree: (folderId: string) => {
        const state = get();
        const newTree = removeFolderNode(state.tree, folderId);
        set(
          { tree: newTree },
          false,
          'removeFolderFromTree'
        );
      },

      /**
       * Add canvas to tree (local update)
       */
      addCanvasToTree: (canvas: CanvasSummary, folderId: string | null) => {
        const state = get();
        const newTree = addCanvasToFolder(state.tree, canvas, folderId);
        set(
          { tree: newTree },
          false,
          'addCanvasToTree'
        );
      },

      /**
       * Remove canvas from tree (local update)
       */
      removeCanvasFromTree: (canvasId: string) => {
        const state = get();
        const newTree = removeCanvasFromFolder(state.tree, canvasId);
        set(
          { tree: newTree },
          false,
          'removeCanvasFromTree'
        );
      },

      /**
       * Reset store
       */
      reset: () => {
        // #739: Create fresh Set to avoid shared reference with initialState
        set({ ...initialState, expandedFolders: new Set<string>() }, false, 'reset');
      },

      /**
       * Set error
       */
      setError: (error: string | null) => {
        set({ error }, false, 'setError');
      },
    }),
    { name: 'folder-store' }
  )
);

// ============================================================================
// Selector Hooks
// ============================================================================

export const useFolderTree = () => useFolderStore((state) => state.tree);
export const useExpandedFolders = () => useFolderStore((state) => state.expandedFolders);
export const useSelectedFolderId = () => useFolderStore((state) => state.selectedFolderId);
export const useSelectedCanvasId = () => useFolderStore((state) => state.selectedCanvasId);
export const useFolderSearchQuery = () => useFolderStore((state) => state.searchQuery);
export const useFolderSearchResults = () => useFolderStore((state) => state.searchResults);
export const useFolderLoading = () => useFolderStore((state) => state.isLoading);
export const useFolderError = () => useFolderStore((state) => state.error);

/**
 * Get a specific folder from the tree
 */
export const useFolder = (folderId: string | null) =>
  useFolderStore((state) =>
    folderId ? findFolderNode(state.tree, folderId) : null
  );

/**
 * Check if a folder is expanded
 */
export const useIsFolderExpanded = (folderId: string) =>
  useFolderStore((state) => state.expandedFolders.has(folderId));
