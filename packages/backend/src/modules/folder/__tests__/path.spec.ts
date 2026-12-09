import { Folder } from '../../../entities/folder.entity';

/**
 * Path Operations Tests
 *
 * Tests for folder path management including:
 * - Building path from parent
 * - Updating descendant paths on move
 * - Calculating depth from path
 * - Detecting circular references
 */

// Mock path utility functions - these would be in a separate file
const PathUtils = {
  /**
   * Build path from parent folder
   */
  buildPath: (parent: Folder | null): string => {
    if (!parent) {
      return '/';
    }
    return parent.path + parent.id + '/';
  },

  /**
   * Calculate depth from path
   */
  getDepthFromPath: (path: string): number => {
    return path.split('/').filter(segment => segment.length > 0).length;
  },

  /**
   * Get ancestor IDs from path
   */
  getAncestorIdsFromPath: (path: string): string[] => {
    return path.split('/').filter(segment => segment.length > 0);
  },

  /**
   * Build full path including current folder
   */
  getFullPath: (folder: Folder): string => {
    return folder.path + folder.id + '/';
  },

  /**
   * Check if potential parent is descendant of folder (circular reference)
   */
  isDescendant: (folder: Folder, potentialParent: Folder): boolean => {
    const folderFullPath = PathUtils.getFullPath(folder);
    return potentialParent.path.startsWith(folderFullPath);
  },

  /**
   * Update path when moving to new parent
   */
  updatePathForMove: (folder: Folder, newParent: Folder | null): string => {
    return PathUtils.buildPath(newParent);
  },

  /**
   * Update descendant path when ancestor moves
   */
  updateDescendantPath: (
    descendant: Folder,
    oldAncestorPath: string,
    newAncestorPath: string,
  ): string => {
    return descendant.path.replace(oldAncestorPath, newAncestorPath);
  },

  /**
   * Validate path format
   */
  isValidPath: (path: string): boolean => {
    // Path should start and end with /
    if (!path.startsWith('/')) return false;
    if (path !== '/' && !path.endsWith('/')) return false;

    // Path segments should be valid UUIDs or empty for root
    const segments = path.split('/').filter(Boolean);
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    for (const segment of segments) {
      if (!uuidRegex.test(segment)) {
        // Allow alphanumeric IDs for flexibility
        if (!/^[a-zA-Z0-9-]+$/.test(segment)) {
          return false;
        }
      }
    }

    return true;
  },

  /**
   * Check if path exceeds maximum depth
   */
  exceedsMaxDepth: (path: string, maxDepth: number = 20): boolean => {
    return PathUtils.getDepthFromPath(path) > maxDepth;
  },
};

describe('Path Operations', () => {
  // Mock folder data
  const createMockFolder = (overrides: Partial<Folder> = {}): Folder =>
    ({
      id: 'folder-123',
      name: 'Test Folder',
      workspaceId: 'workspace-123',
      parentId: null,
      path: '/',
      iconUrl: null,
      color: null,
      sortOrder: 0,
      isArchived: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      workspace: null as any,
      parent: null,
      children: [],
      canvases: [],
      get fullPath() {
        return this.path + this.id + '/';
      },
      get ancestorIds() {
        return this.path.split('/').filter(Boolean);
      },
      get depth() {
        return this.ancestorIds.length;
      },
      ...overrides,
    }) as Folder;

  describe('buildPath', () => {
    it('should return "/" for root folder (no parent)', () => {
      const result = PathUtils.buildPath(null);
      expect(result).toBe('/');
    });

    it('should build correct path from single parent', () => {
      const parent = createMockFolder({
        id: 'parent-id',
        path: '/',
      });

      const result = PathUtils.buildPath(parent);
      expect(result).toBe('/parent-id/');
    });

    it('should build correct path from nested parent', () => {
      const grandparent = createMockFolder({
        id: 'grandparent-id',
        path: '/',
      });

      const parent = createMockFolder({
        id: 'parent-id',
        path: '/grandparent-id/',
        parentId: grandparent.id,
      });

      const result = PathUtils.buildPath(parent);
      expect(result).toBe('/grandparent-id/parent-id/');
    });

    it('should build deeply nested path', () => {
      const deepParent = createMockFolder({
        id: 'level-5',
        path: '/level-1/level-2/level-3/level-4/',
      });

      const result = PathUtils.buildPath(deepParent);
      expect(result).toBe('/level-1/level-2/level-3/level-4/level-5/');
    });
  });

  describe('getDepthFromPath', () => {
    it('should return 0 for root path', () => {
      const depth = PathUtils.getDepthFromPath('/');
      expect(depth).toBe(0);
    });

    it('should return 1 for first-level folder', () => {
      const depth = PathUtils.getDepthFromPath('/folder-1/');
      expect(depth).toBe(1);
    });

    it('should return correct depth for nested folders', () => {
      expect(PathUtils.getDepthFromPath('/a/')).toBe(1);
      expect(PathUtils.getDepthFromPath('/a/b/')).toBe(2);
      expect(PathUtils.getDepthFromPath('/a/b/c/')).toBe(3);
      expect(PathUtils.getDepthFromPath('/a/b/c/d/e/')).toBe(5);
    });

    it('should handle maximum depth (20 levels)', () => {
      const maxPath = '/' + Array.from({ length: 20 }, (_, i) => `level-${i}`).join('/') + '/';
      const depth = PathUtils.getDepthFromPath(maxPath);
      expect(depth).toBe(20);
    });
  });

  describe('getAncestorIdsFromPath', () => {
    it('should return empty array for root path', () => {
      const ancestors = PathUtils.getAncestorIdsFromPath('/');
      expect(ancestors).toEqual([]);
    });

    it('should return single ancestor for first-level folder', () => {
      const ancestors = PathUtils.getAncestorIdsFromPath('/parent-id/');
      expect(ancestors).toEqual(['parent-id']);
    });

    it('should return all ancestors in correct order', () => {
      const ancestors = PathUtils.getAncestorIdsFromPath('/grandparent/parent/');
      expect(ancestors).toEqual(['grandparent', 'parent']);
    });

    it('should handle deeply nested paths', () => {
      const path = '/a/b/c/d/e/';
      const ancestors = PathUtils.getAncestorIdsFromPath(path);
      expect(ancestors).toEqual(['a', 'b', 'c', 'd', 'e']);
    });
  });

  describe('getFullPath', () => {
    it('should return correct full path for root folder', () => {
      const folder = createMockFolder({ id: 'root-folder', path: '/' });
      const fullPath = PathUtils.getFullPath(folder);
      expect(fullPath).toBe('/root-folder/');
    });

    it('should return correct full path for nested folder', () => {
      const folder = createMockFolder({
        id: 'child-folder',
        path: '/parent-folder/',
      });
      const fullPath = PathUtils.getFullPath(folder);
      expect(fullPath).toBe('/parent-folder/child-folder/');
    });
  });

  describe('isDescendant (circular reference detection)', () => {
    it('should return false for unrelated folders', () => {
      const folder1 = createMockFolder({ id: 'folder-1', path: '/' });
      const folder2 = createMockFolder({ id: 'folder-2', path: '/' });

      const result = PathUtils.isDescendant(folder1, folder2);
      expect(result).toBe(false);
    });

    it('should return true when potential parent is direct child', () => {
      const parent = createMockFolder({ id: 'parent', path: '/' });
      const child = createMockFolder({
        id: 'child',
        path: '/parent/',
        parentId: 'parent',
      });

      const result = PathUtils.isDescendant(parent, child);
      expect(result).toBe(true);
    });

    it('should return true when potential parent is deeply nested descendant', () => {
      const ancestor = createMockFolder({ id: 'ancestor', path: '/' });
      const descendant = createMockFolder({
        id: 'descendant',
        path: '/ancestor/mid-1/mid-2/mid-3/',
      });

      const result = PathUtils.isDescendant(ancestor, descendant);
      expect(result).toBe(true);
    });

    it('should return false when potential parent is actual parent', () => {
      const parent = createMockFolder({ id: 'parent', path: '/' });
      const child = createMockFolder({
        id: 'child',
        path: '/parent/',
        parentId: 'parent',
      });

      const result = PathUtils.isDescendant(child, parent);
      expect(result).toBe(false);
    });

    it('should return false for sibling folders', () => {
      const sibling1 = createMockFolder({
        id: 'sibling-1',
        path: '/parent/',
      });
      const sibling2 = createMockFolder({
        id: 'sibling-2',
        path: '/parent/',
      });

      expect(PathUtils.isDescendant(sibling1, sibling2)).toBe(false);
      expect(PathUtils.isDescendant(sibling2, sibling1)).toBe(false);
    });
  });

  describe('updatePathForMove', () => {
    it('should return "/" when moving to root', () => {
      const folder = createMockFolder({ path: '/old-parent/' });
      const newPath = PathUtils.updatePathForMove(folder, null);
      expect(newPath).toBe('/');
    });

    it('should return correct path when moving to new parent', () => {
      const folder = createMockFolder({ path: '/old-parent/' });
      const newParent = createMockFolder({ id: 'new-parent', path: '/' });

      const newPath = PathUtils.updatePathForMove(folder, newParent);
      expect(newPath).toBe('/new-parent/');
    });

    it('should return correct path when moving to nested parent', () => {
      const folder = createMockFolder({ path: '/' });
      const newParent = createMockFolder({
        id: 'deep-parent',
        path: '/level-1/level-2/',
      });

      const newPath = PathUtils.updatePathForMove(folder, newParent);
      expect(newPath).toBe('/level-1/level-2/deep-parent/');
    });
  });

  describe('updateDescendantPath', () => {
    it('should update descendant path when ancestor moves', () => {
      const oldAncestorPath = '/old-parent/';
      const newAncestorPath = '/new-parent/';

      const descendant = createMockFolder({
        id: 'descendant',
        path: '/old-parent/child/',
      });

      const newPath = PathUtils.updateDescendantPath(descendant, oldAncestorPath, newAncestorPath);
      expect(newPath).toBe('/new-parent/child/');
    });

    it('should handle deeply nested descendants', () => {
      const oldAncestorPath = '/a/b/';
      const newAncestorPath = '/x/y/z/';

      const descendant = createMockFolder({
        path: '/a/b/c/d/e/',
      });

      const newPath = PathUtils.updateDescendantPath(descendant, oldAncestorPath, newAncestorPath);
      expect(newPath).toBe('/x/y/z/c/d/e/');
    });

    it('should handle moving to root', () => {
      const oldAncestorPath = '/old-parent/';
      const newAncestorPath = '/';

      const descendant = createMockFolder({
        path: '/old-parent/child/',
      });

      const newPath = PathUtils.updateDescendantPath(descendant, oldAncestorPath, newAncestorPath);
      expect(newPath).toBe('/child/');
    });
  });

  describe('isValidPath', () => {
    it('should return true for root path', () => {
      expect(PathUtils.isValidPath('/')).toBe(true);
    });

    it('should return true for valid paths', () => {
      expect(PathUtils.isValidPath('/folder-1/')).toBe(true);
      expect(PathUtils.isValidPath('/folder-1/folder-2/')).toBe(true);
      expect(PathUtils.isValidPath('/abc-123/def-456/')).toBe(true);
    });

    it('should return true for UUID paths', () => {
      expect(PathUtils.isValidPath('/550e8400-e29b-41d4-a716-446655440000/')).toBe(true);
    });

    it('should return false for paths not starting with /', () => {
      expect(PathUtils.isValidPath('folder/')).toBe(false);
      expect(PathUtils.isValidPath('folder-1/folder-2/')).toBe(false);
    });

    it('should return false for paths not ending with /', () => {
      expect(PathUtils.isValidPath('/folder')).toBe(false);
      expect(PathUtils.isValidPath('/folder-1/folder-2')).toBe(false);
    });
  });

  describe('exceedsMaxDepth', () => {
    it('should return false for root path', () => {
      expect(PathUtils.exceedsMaxDepth('/')).toBe(false);
    });

    it('should return false for paths within limit', () => {
      const path = '/' + Array.from({ length: 19 }, (_, i) => `l${i}`).join('/') + '/';
      expect(PathUtils.exceedsMaxDepth(path, 20)).toBe(false);
    });

    it('should return false for path at exactly max depth', () => {
      const path = '/' + Array.from({ length: 20 }, (_, i) => `l${i}`).join('/') + '/';
      expect(PathUtils.exceedsMaxDepth(path, 20)).toBe(false);
    });

    it('should return true for paths exceeding limit', () => {
      const path = '/' + Array.from({ length: 21 }, (_, i) => `l${i}`).join('/') + '/';
      expect(PathUtils.exceedsMaxDepth(path, 20)).toBe(true);
    });

    it('should respect custom max depth', () => {
      const path = '/a/b/c/d/e/f/';
      expect(PathUtils.exceedsMaxDepth(path, 5)).toBe(true);
      expect(PathUtils.exceedsMaxDepth(path, 6)).toBe(false);
      expect(PathUtils.exceedsMaxDepth(path, 10)).toBe(false);
    });
  });

  describe('Folder entity helper methods', () => {
    it('fullPath getter should return correct path', () => {
      const folder = createMockFolder({
        id: 'my-folder',
        path: '/parent/',
      });

      expect(folder.fullPath).toBe('/parent/my-folder/');
    });

    it('ancestorIds getter should return correct ancestors', () => {
      const folder = createMockFolder({
        path: '/grandparent/parent/',
      });

      expect(folder.ancestorIds).toEqual(['grandparent', 'parent']);
    });

    it('depth getter should return correct depth', () => {
      const rootFolder = createMockFolder({ path: '/' });
      const level1 = createMockFolder({ path: '/a/' });
      const level3 = createMockFolder({ path: '/a/b/c/' });

      expect(rootFolder.depth).toBe(0);
      expect(level1.depth).toBe(1);
      expect(level3.depth).toBe(3);
    });
  });

  describe('Edge cases', () => {
    it('should handle empty string path gracefully', () => {
      const depth = PathUtils.getDepthFromPath('');
      expect(depth).toBe(0);
    });

    it('should handle path with trailing slashes correctly', () => {
      // All paths should end with / so this tests the normal case
      const path = '/a/b/c/';
      expect(PathUtils.getDepthFromPath(path)).toBe(3);
    });

    it('should handle UUID folder IDs in path', () => {
      const path = '/550e8400-e29b-41d4-a716-446655440000/660e8400-e29b-41d4-a716-446655440001/';
      const ancestors = PathUtils.getAncestorIdsFromPath(path);

      expect(ancestors).toHaveLength(2);
      expect(ancestors[0]).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(ancestors[1]).toBe('660e8400-e29b-41d4-a716-446655440001');
    });

    it('should handle maximum path length scenario', () => {
      // 20 levels with UUID-like IDs
      const segments = Array.from(
        { length: 20 },
        (_, i) => `folder-${i.toString().padStart(4, '0')}`,
      );
      const maxPath = '/' + segments.join('/') + '/';

      expect(PathUtils.getDepthFromPath(maxPath)).toBe(20);
      expect(PathUtils.exceedsMaxDepth(maxPath, 20)).toBe(false);
      expect(PathUtils.exceedsMaxDepth(maxPath, 19)).toBe(true);
    });
  });
});
