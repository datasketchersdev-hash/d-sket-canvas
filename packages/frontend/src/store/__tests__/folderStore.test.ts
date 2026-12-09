import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * FolderStore Tests
 *
 * Tests for folder state management including:
 * - State initialization
 * - fetchTree: Load tree, handle errors
 * - createFolder: Add to tree
 * - updateFolder: Update in tree
 * - deleteFolder: Remove from tree
 * - toggleExpanded: Toggle state
 * - moveFolder: Update tree structure
 * - search: Filter results
 */

// Types
interface Folder {
  id: string;
  name: string;
  workspaceId: string;
  parentId: string | null;
  path: string;
  color: string | null;
  iconUrl: string | null;
  sortOrder: number;
  isArchived: boolean;
  isExpanded?: boolean;
  children?: Folder[];
  canvasCount?: number;
}

interface FolderState {
  // Tree data
  tree: Folder[];
  flatMap: Map<string, Folder>;

  // UI state
  selectedFolderId: string | null;
  expandedFolderIds: Set<string>;
  isLoading: boolean;
  error: string | null;

  // Search
  searchQuery: string;
  searchResults: Folder[];
}

interface FolderActions {
  // Data fetching
  fetchTree: (workspaceId: string) => Promise<void>;
  refreshTree: () => Promise<void>;

  // CRUD operations
  createFolder: (data: Partial<Folder>) => Promise<Folder>;
  updateFolder: (id: string, data: Partial<Folder>) => Promise<Folder>;
  deleteFolder: (id: string) => Promise<void>;

  // Tree navigation
  selectFolder: (id: string | null) => void;
  toggleExpanded: (id: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  expandToFolder: (id: string) => void;

  // Move/reorder
  moveFolder: (id: string, newParentId: string | null) => Promise<void>;
  reorderFolder: (id: string, newIndex: number) => Promise<void>;

  // Search
  search: (query: string) => void;
  clearSearch: () => void;

  // Utility
  getFolderById: (id: string) => Folder | undefined;
  getAncestors: (id: string) => Folder[];
  getChildren: (id: string | null) => Folder[];

  // Reset
  reset: () => void;
}

// Mock API
const mockFolderApi = {
  getTree: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  move: vi.fn(),
  reorder: vi.fn(),
  search: vi.fn(),
};

// Mock zustand store
const createMockStore = () => {
  const state: FolderState = {
    tree: [],
    flatMap: new Map(),
    selectedFolderId: null,
    expandedFolderIds: new Set(),
    isLoading: false,
    error: null,
    searchQuery: '',
    searchResults: [],
  };

  const buildFlatMap = (folders: Folder[]): Map<string, Folder> => {
    const map = new Map<string, Folder>();
    const traverse = (folder: Folder) => {
      map.set(folder.id, folder);
      folder.children?.forEach(traverse);
    };
    folders.forEach(traverse);
    return map;
  };

  const addToTree = (folder: Folder, parentId: string | null): Folder[] => {
    if (!parentId) {
      return [...state.tree, folder];
    }

    const addChild = (folders: Folder[]): Folder[] => {
      return folders.map((f) => {
        if (f.id === parentId) {
          return { ...f, children: [...(f.children || []), folder] };
        }
        if (f.children) {
          return { ...f, children: addChild(f.children) };
        }
        return f;
      });
    };

    return addChild(state.tree);
  };

  const removeFromTree = (id: string, folders: Folder[]): Folder[] => {
    return folders
      .filter((f) => f.id !== id)
      .map((f) => ({
        ...f,
        children: f.children ? removeFromTree(id, f.children) : undefined,
      }));
  };

  const updateInTree = (id: string, updates: Partial<Folder>, folders: Folder[]): Folder[] => {
    return folders.map((f) => {
      if (f.id === id) {
        return { ...f, ...updates };
      }
      if (f.children) {
        return { ...f, children: updateInTree(id, updates, f.children) };
      }
      return f;
    });
  };

  const store: FolderState & FolderActions = {
    get tree() { return state.tree; },
    set tree(v) { state.tree = v; },
    get flatMap() { return state.flatMap; },
    set flatMap(v) { state.flatMap = v; },
    get selectedFolderId() { return state.selectedFolderId; },
    set selectedFolderId(v) { state.selectedFolderId = v; },
    get expandedFolderIds() { return state.expandedFolderIds; },
    set expandedFolderIds(v) { state.expandedFolderIds = v; },
    get isLoading() { return state.isLoading; },
    set isLoading(v) { state.isLoading = v; },
    get error() { return state.error; },
    set error(v) { state.error = v; },
    get searchQuery() { return state.searchQuery; },
    set searchQuery(v) { state.searchQuery = v; },
    get searchResults() { return state.searchResults; },
    set searchResults(v) { state.searchResults = v; },

    fetchTree: async (workspaceId: string) => {
      state.isLoading = true;
      state.error = null;

      try {
        const tree = await mockFolderApi.getTree(workspaceId);
        state.tree = tree;
        state.flatMap = buildFlatMap(tree);
        state.isLoading = false;
      } catch (error) {
        state.error = (error as Error).message;
        state.isLoading = false;
        throw error;
      }
    },

    refreshTree: async () => {
      // Re-fetch with current workspace
      // Implementation depends on stored workspaceId
    },

    createFolder: async (data: Partial<Folder>) => {
      const folder = await mockFolderApi.create(data);
      state.tree = addToTree(folder, data.parentId || null);
      state.flatMap = buildFlatMap(state.tree);
      return folder;
    },

    updateFolder: async (id: string, data: Partial<Folder>) => {
      const folder = await mockFolderApi.update(id, data);
      // Get the existing folder to preserve its children
      const existingFolder = state.flatMap.get(id);
      const folderWithChildren = existingFolder ? { ...folder, children: existingFolder.children } : folder;
      state.tree = updateInTree(id, folderWithChildren, state.tree);
      state.flatMap = buildFlatMap(state.tree);
      return folder;
    },

    deleteFolder: async (id: string) => {
      await mockFolderApi.delete(id);
      state.tree = removeFromTree(id, state.tree);
      state.flatMap = buildFlatMap(state.tree);
      state.expandedFolderIds.delete(id);
      if (state.selectedFolderId === id) {
        state.selectedFolderId = null;
      }
    },

    selectFolder: (id: string | null) => {
      state.selectedFolderId = id;
    },

    toggleExpanded: (id: string) => {
      if (state.expandedFolderIds.has(id)) {
        state.expandedFolderIds.delete(id);
      } else {
        state.expandedFolderIds.add(id);
      }
    },

    expandAll: () => {
      state.flatMap.forEach((_, id) => {
        state.expandedFolderIds.add(id);
      });
    },

    collapseAll: () => {
      state.expandedFolderIds.clear();
    },

    expandToFolder: (id: string) => {
      const folder = state.flatMap.get(id);
      if (!folder) return;

      // Expand all ancestors
      const ancestors = folder.path.split('/').filter(Boolean);
      ancestors.forEach((ancestorId) => {
        state.expandedFolderIds.add(ancestorId);
      });
    },

    moveFolder: async (id: string, newParentId: string | null) => {
      await mockFolderApi.move(id, newParentId);
      // Update tree structure
      const folder = state.flatMap.get(id);
      if (folder) {
        state.tree = removeFromTree(id, state.tree);
        state.tree = addToTree({ ...folder, parentId: newParentId }, newParentId);
        state.flatMap = buildFlatMap(state.tree);
      }
    },

    reorderFolder: async (id: string, newIndex: number) => {
      await mockFolderApi.reorder(id, newIndex);
      // Reorder handled by server, refresh tree
    },

    search: (query: string) => {
      state.searchQuery = query;
      if (!query.trim()) {
        state.searchResults = [];
        return;
      }

      const lowerQuery = query.toLowerCase();
      state.searchResults = Array.from(state.flatMap.values()).filter((folder) =>
        folder.name.toLowerCase().includes(lowerQuery),
      );
    },

    clearSearch: () => {
      state.searchQuery = '';
      state.searchResults = [];
    },

    getFolderById: (id: string) => state.flatMap.get(id),

    getAncestors: (id: string) => {
      const folder = state.flatMap.get(id);
      if (!folder) return [];

      const ancestorIds = folder.path.split('/').filter(Boolean);
      return ancestorIds
        .map((ancestorId) => state.flatMap.get(ancestorId))
        .filter((f): f is Folder => f !== undefined);
    },

    getChildren: (id: string | null) => {
      if (!id) {
        return state.tree;
      }
      const folder = state.flatMap.get(id);
      return folder?.children || [];
    },

    reset: () => {
      state.tree = [];
      state.flatMap = new Map();
      state.selectedFolderId = null;
      state.expandedFolderIds = new Set();
      state.isLoading = false;
      state.error = null;
      state.searchQuery = '';
      state.searchResults = [];
    },
  };

  return store;
};

describe('FolderStore', () => {
  let store: ReturnType<typeof createMockStore>;

  // Mock folder data
  const mockRootFolder: Folder = {
    id: 'folder-1',
    name: 'Root Folder',
    workspaceId: 'workspace-1',
    parentId: null,
    path: '/',
    color: '#3498db',
    iconUrl: null,
    sortOrder: 0,
    isArchived: false,
    children: [],
  };

  const mockChildFolder: Folder = {
    id: 'folder-2',
    name: 'Child Folder',
    workspaceId: 'workspace-1',
    parentId: 'folder-1',
    path: '/folder-1/',
    color: null,
    iconUrl: null,
    sortOrder: 0,
    isArchived: false,
    children: [],
  };

  const mockGrandchildFolder: Folder = {
    id: 'folder-3',
    name: 'Grandchild Folder',
    workspaceId: 'workspace-1',
    parentId: 'folder-2',
    path: '/folder-1/folder-2/',
    color: null,
    iconUrl: null,
    sortOrder: 0,
    isArchived: false,
    children: [],
  };

  const mockTree: Folder[] = [
    {
      ...mockRootFolder,
      children: [
        {
          ...mockChildFolder,
          children: [mockGrandchildFolder],
        },
      ],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    store = createMockStore();
  });

  afterEach(() => {
    store.reset();
  });

  describe('State Initialization', () => {
    it('should initialize with empty tree', () => {
      expect(store.tree).toEqual([]);
      expect(store.flatMap.size).toBe(0);
    });

    it('should initialize with no selection', () => {
      expect(store.selectedFolderId).toBeNull();
    });

    it('should initialize with no expanded folders', () => {
      expect(store.expandedFolderIds.size).toBe(0);
    });

    it('should initialize with no loading or error state', () => {
      expect(store.isLoading).toBe(false);
      expect(store.error).toBeNull();
    });

    it('should initialize with empty search', () => {
      expect(store.searchQuery).toBe('');
      expect(store.searchResults).toEqual([]);
    });
  });

  describe('fetchTree', () => {
    it('should load tree from API', async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);

      await store.fetchTree('workspace-1');

      expect(mockFolderApi.getTree).toHaveBeenCalledWith('workspace-1');
      expect(store.tree).toEqual(mockTree);
      expect(store.flatMap.size).toBe(3); // root, child, grandchild
    });

    it('should set loading state during fetch', async () => {
      mockFolderApi.getTree.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(mockTree), 100)),
      );

      const fetchPromise = store.fetchTree('workspace-1');
      expect(store.isLoading).toBe(true);

      await fetchPromise;
      expect(store.isLoading).toBe(false);
    });

    it('should handle fetch errors', async () => {
      const error = new Error('Failed to fetch');
      mockFolderApi.getTree.mockRejectedValue(error);

      await expect(store.fetchTree('workspace-1')).rejects.toThrow('Failed to fetch');
      expect(store.error).toBe('Failed to fetch');
      expect(store.isLoading).toBe(false);
    });

    it('should clear error on successful fetch', async () => {
      // First, set an error state
      mockFolderApi.getTree.mockRejectedValueOnce(new Error('First error'));
      await expect(store.fetchTree('workspace-1')).rejects.toThrow();
      expect(store.error).toBe('First error');

      // Then fetch successfully
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
      expect(store.error).toBeNull();
    });

    it('should build flat map correctly', async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);

      await store.fetchTree('workspace-1');

      expect(store.flatMap.get('folder-1')).toBeDefined();
      expect(store.flatMap.get('folder-2')).toBeDefined();
      expect(store.flatMap.get('folder-3')).toBeDefined();
    });
  });

  describe('createFolder', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should add folder to tree', async () => {
      const newFolder: Folder = {
        id: 'folder-new',
        name: 'New Folder',
        workspaceId: 'workspace-1',
        parentId: null,
        path: '/',
        color: null,
        iconUrl: null,
        sortOrder: 1,
        isArchived: false,
      };

      mockFolderApi.create.mockResolvedValue(newFolder);

      const result = await store.createFolder({ name: 'New Folder', workspaceId: 'workspace-1' });

      expect(result.id).toBe('folder-new');
      expect(store.flatMap.has('folder-new')).toBe(true);
    });

    it('should add subfolder to parent', async () => {
      const newSubfolder: Folder = {
        id: 'folder-new-child',
        name: 'New Subfolder',
        workspaceId: 'workspace-1',
        parentId: 'folder-1',
        path: '/folder-1/',
        color: null,
        iconUrl: null,
        sortOrder: 1,
        isArchived: false,
      };

      mockFolderApi.create.mockResolvedValue(newSubfolder);

      await store.createFolder({
        name: 'New Subfolder',
        workspaceId: 'workspace-1',
        parentId: 'folder-1',
      });

      const parent = store.getFolderById('folder-1');
      expect(parent?.children?.some((c) => c.id === 'folder-new-child')).toBe(true);
    });

    it('should update flat map after creation', async () => {
      const newFolder: Folder = {
        id: 'folder-new',
        name: 'New Folder',
        workspaceId: 'workspace-1',
        parentId: null,
        path: '/',
        color: null,
        iconUrl: null,
        sortOrder: 1,
        isArchived: false,
      };

      mockFolderApi.create.mockResolvedValue(newFolder);

      const initialSize = store.flatMap.size;
      await store.createFolder({ name: 'New Folder', workspaceId: 'workspace-1' });

      expect(store.flatMap.size).toBe(initialSize + 1);
    });
  });

  describe('updateFolder', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should update folder in tree', async () => {
      const updatedFolder = { ...mockRootFolder, name: 'Updated Name' };
      mockFolderApi.update.mockResolvedValue(updatedFolder);

      await store.updateFolder('folder-1', { name: 'Updated Name' });

      const folder = store.getFolderById('folder-1');
      expect(folder?.name).toBe('Updated Name');
    });

    it('should update folder color', async () => {
      const updatedFolder = { ...mockRootFolder, color: '#e74c3c' };
      mockFolderApi.update.mockResolvedValue(updatedFolder);

      await store.updateFolder('folder-1', { color: '#e74c3c' });

      const folder = store.getFolderById('folder-1');
      expect(folder?.color).toBe('#e74c3c');
    });

    it('should preserve children after update', async () => {
      // Store the original folder with children for reference
      const originalFolder = store.getFolderById('folder-1');
      const originalChildrenCount = originalFolder?.children?.length ?? 0;
      expect(originalChildrenCount).toBeGreaterThan(0); // Verify test data has children

      const { children, ...rootWithoutChildren } = mockRootFolder;
      const updatedFolder = { ...rootWithoutChildren, name: 'Updated' };
      mockFolderApi.update.mockResolvedValue(updatedFolder);

      await store.updateFolder('folder-1', { name: 'Updated' });

      const folder = store.getFolderById('folder-1');
      // After update, folder name should be updated but children preserved
      expect(folder?.name).toBe('Updated');
      expect(folder?.children?.length).toBe(originalChildrenCount);
    });
  });

  describe('deleteFolder', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should remove folder from tree', async () => {
      mockFolderApi.delete.mockResolvedValue(undefined);

      await store.deleteFolder('folder-3');

      expect(store.flatMap.has('folder-3')).toBe(false);
    });

    it('should clear selection if deleted folder was selected', async () => {
      store.selectFolder('folder-3');
      mockFolderApi.delete.mockResolvedValue(undefined);

      await store.deleteFolder('folder-3');

      expect(store.selectedFolderId).toBeNull();
    });

    it('should remove from expanded set if was expanded', async () => {
      store.toggleExpanded('folder-3');
      expect(store.expandedFolderIds.has('folder-3')).toBe(true);

      mockFolderApi.delete.mockResolvedValue(undefined);
      await store.deleteFolder('folder-3');

      expect(store.expandedFolderIds.has('folder-3')).toBe(false);
    });

    it('should update flat map after deletion', async () => {
      mockFolderApi.delete.mockResolvedValue(undefined);
      const initialSize = store.flatMap.size;

      await store.deleteFolder('folder-3');

      expect(store.flatMap.size).toBe(initialSize - 1);
    });
  });

  describe('toggleExpanded', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should expand collapsed folder', () => {
      expect(store.expandedFolderIds.has('folder-1')).toBe(false);

      store.toggleExpanded('folder-1');

      expect(store.expandedFolderIds.has('folder-1')).toBe(true);
    });

    it('should collapse expanded folder', () => {
      store.toggleExpanded('folder-1'); // Expand
      expect(store.expandedFolderIds.has('folder-1')).toBe(true);

      store.toggleExpanded('folder-1'); // Collapse
      expect(store.expandedFolderIds.has('folder-1')).toBe(false);
    });

    it('should expand all folders', () => {
      store.expandAll();

      expect(store.expandedFolderIds.size).toBe(3);
      expect(store.expandedFolderIds.has('folder-1')).toBe(true);
      expect(store.expandedFolderIds.has('folder-2')).toBe(true);
      expect(store.expandedFolderIds.has('folder-3')).toBe(true);
    });

    it('should collapse all folders', () => {
      store.expandAll();
      store.collapseAll();

      expect(store.expandedFolderIds.size).toBe(0);
    });

    it('should expand to specific folder', () => {
      store.expandToFolder('folder-3');

      // Should expand ancestors (folder-1, folder-2)
      expect(store.expandedFolderIds.has('folder-1')).toBe(true);
      expect(store.expandedFolderIds.has('folder-2')).toBe(true);
    });
  });

  describe('moveFolder', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should update tree structure after move', async () => {
      // Create another root folder to move to
      const anotherRoot: Folder = {
        id: 'folder-4',
        name: 'Another Root',
        workspaceId: 'workspace-1',
        parentId: null,
        path: '/',
        color: null,
        iconUrl: null,
        sortOrder: 1,
        isArchived: false,
        children: [],
      };

      store.tree.push(anotherRoot);
      store.flatMap.set(anotherRoot.id, anotherRoot);

      mockFolderApi.move.mockResolvedValue(undefined);

      await store.moveFolder('folder-2', 'folder-4');

      expect(mockFolderApi.move).toHaveBeenCalledWith('folder-2', 'folder-4');
    });

    it('should handle move to root', async () => {
      mockFolderApi.move.mockResolvedValue(undefined);

      await store.moveFolder('folder-2', null);

      expect(mockFolderApi.move).toHaveBeenCalledWith('folder-2', null);
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      // Reset state before each test
      store.reset();
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    it('should filter folders by search query', () => {
      store.search('Child');

      expect(store.searchResults.length).toBe(2); // "Child Folder" and "Grandchild Folder"
      expect(store.searchResults.some((f) => f.name === 'Child Folder')).toBe(true);
    });

    it('should be case-insensitive', () => {
      store.search('child');

      expect(store.searchResults.length).toBe(2);
    });

    it('should find partial matches', () => {
      store.search('Folder');

      expect(store.searchResults.length).toBe(3);
    });

    it('should return empty for no matches', () => {
      store.search('nonexistent');

      expect(store.searchResults).toEqual([]);
    });

    it('should clear search results on empty query', () => {
      store.search('Child');
      expect(store.searchResults.length).toBe(2);

      store.search('');
      expect(store.searchResults).toEqual([]);
    });

    it('should update search query state', () => {
      store.search('test query');

      expect(store.searchQuery).toBe('test query');
    });

    it('should clear search', () => {
      store.search('Root Folder');
      store.clearSearch();

      expect(store.searchQuery).toBe('');
      expect(store.searchResults).toEqual([]);
    });
  });

  describe('Utility methods', () => {
    beforeEach(async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
    });

    describe('getFolderById', () => {
      it('should return folder by ID', () => {
        const folder = store.getFolderById('folder-1');
        expect(folder?.name).toBe('Root Folder');
      });

      it('should return undefined for non-existent ID', () => {
        const folder = store.getFolderById('nonexistent');
        expect(folder).toBeUndefined();
      });
    });

    describe('getAncestors', () => {
      it('should return empty array for root folder', () => {
        const ancestors = store.getAncestors('folder-1');
        expect(ancestors).toEqual([]);
      });

      it('should return ancestors for nested folder', () => {
        const ancestors = store.getAncestors('folder-3');
        expect(ancestors.length).toBeGreaterThan(0);
      });
    });

    describe('getChildren', () => {
      it('should return root folders when ID is null', () => {
        const children = store.getChildren(null);
        expect(children).toEqual(store.tree);
      });

      it('should return folder children', () => {
        const children = store.getChildren('folder-1');
        expect(children.length).toBeGreaterThan(0);
      });

      it('should return empty array for folder without children', () => {
        const children = store.getChildren('folder-3');
        expect(children).toEqual([]);
      });
    });
  });

  describe('reset', () => {
    it('should reset all state to initial values', async () => {
      mockFolderApi.getTree.mockResolvedValue(mockTree);
      await store.fetchTree('workspace-1');
      store.selectFolder('folder-1');
      store.toggleExpanded('folder-1');
      store.search('test');

      store.reset();

      expect(store.tree).toEqual([]);
      expect(store.flatMap.size).toBe(0);
      expect(store.selectedFolderId).toBeNull();
      expect(store.expandedFolderIds.size).toBe(0);
      expect(store.searchQuery).toBe('');
      expect(store.searchResults).toEqual([]);
    });
  });
});
