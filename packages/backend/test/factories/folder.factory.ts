/**
 * Folder Factory
 *
 * Factory functions for creating Folder entities with hierarchical structure.
 * Supports materialized path pattern for tree operations.
 */

import { v4 as uuidv4 } from 'uuid';
import { Folder } from '../../src/entities';

/**
 * Create a basic folder entity
 */
export const createFolder = (overrides?: Partial<Folder>): Folder => {
  const folder = new Folder();

  folder.id = overrides?.id ?? uuidv4();
  folder.name = overrides?.name ?? `Folder ${Date.now()}`;
  folder.workspaceId = overrides?.workspaceId ?? uuidv4();
  folder.parentId = overrides?.parentId ?? null;
  folder.path = overrides?.path ?? '/';
  folder.depth = overrides?.depth ?? 0;
  folder.position = overrides?.position ?? 0;
  folder.icon = overrides?.icon ?? null;
  folder.color = overrides?.color ?? null;
  folder.isExpanded = overrides?.isExpanded ?? true;
  folder.iconUrl = overrides?.iconUrl ?? null;
  folder.sortOrder = overrides?.sortOrder ?? 0;
  folder.isArchived = overrides?.isArchived ?? false;
  folder.createdBy = overrides?.createdBy ?? null;
  folder.createdAt = overrides?.createdAt ?? new Date();
  folder.updatedAt = overrides?.updatedAt ?? new Date();
  folder.deletedAt = overrides?.deletedAt ?? null;

  return folder;
};

/**
 * Create a root folder (no parent)
 */
export const createRootFolder = (workspaceId: string, overrides?: Partial<Folder>): Folder => {
  return createFolder({
    workspaceId,
    parentId: null,
    path: '/',
    depth: 0,
    ...overrides,
  });
};

/**
 * Create a child folder with proper path
 */
export const createChildFolder = (parent: Folder, overrides?: Partial<Folder>): Folder => {
  const parentPath = parent.path === '/' ? '/' : parent.path;
  const newPath = `${parentPath}${parent.id}/`;

  return createFolder({
    workspaceId: parent.workspaceId,
    parentId: parent.id,
    path: newPath,
    depth: parent.depth + 1,
    createdBy: parent.createdBy,
    ...overrides,
  });
};

/**
 * Create nested folders to a specified depth
 */
export const createNestedFolders = (
  workspaceId: string,
  depth: number,
  overrides?: Partial<Folder>,
): Folder[] => {
  const folders: Folder[] = [];

  // Create root folder
  const root = createRootFolder(workspaceId, {
    name: 'Root',
    ...overrides,
  });
  folders.push(root);

  // Create nested folders
  let currentParent = root;
  for (let i = 1; i < depth; i++) {
    const child = createChildFolder(currentParent, {
      name: `Level ${i}`,
      position: 0,
    });
    folders.push(child);
    currentParent = child;
  }

  return folders;
};

/**
 * Create a folder hierarchy (tree structure)
 */
export const createFolderTree = (
  workspaceId: string,
  structure: {
    name: string;
    children?: Array<{ name: string; children?: any[] }>;
  },
  parent?: Folder,
): Folder[] => {
  const folders: Folder[] = [];

  const folder = parent
    ? createChildFolder(parent, { name: structure.name })
    : createRootFolder(workspaceId, { name: structure.name });

  folders.push(folder);

  if (structure.children) {
    structure.children.forEach((childStructure, index) => {
      const childFolder = createChildFolder(folder, {
        name: childStructure.name,
        position: index,
      });
      folders.push(childFolder);

      if (childStructure.children) {
        const descendants = createFolderTree(workspaceId, childStructure, childFolder);
        // Skip the first one as it's already added
        folders.push(...descendants.slice(1));
      }
    });
  }

  return folders;
};

/**
 * Create a folder with an icon
 */
export const createFolderWithIcon = (icon: string, overrides?: Partial<Folder>): Folder => {
  return createFolder({
    icon,
    ...overrides,
  });
};

/**
 * Create a folder with a color
 */
export const createColoredFolder = (color: string, overrides?: Partial<Folder>): Folder => {
  return createFolder({
    color,
    ...overrides,
  });
};

/**
 * Create an archived folder
 */
export const createArchivedFolder = (overrides?: Partial<Folder>): Folder => {
  return createFolder({
    isArchived: true,
    ...overrides,
  });
};

/**
 * Create a deleted folder (soft delete)
 */
export const createDeletedFolder = (overrides?: Partial<Folder>): Folder => {
  return createFolder({
    deletedAt: new Date(),
    ...overrides,
  });
};

/**
 * Create multiple sibling folders
 */
export const createSiblingFolders = (
  workspaceId: string,
  count: number,
  parentId?: string,
  overrides?: Partial<Folder>,
): Folder[] => {
  const basePath = parentId ? `/${parentId}/` : '/';
  const depth = parentId ? 1 : 0;

  return Array.from({ length: count }, (_, index) =>
    createFolder({
      workspaceId,
      parentId: parentId ?? null,
      path: basePath,
      depth,
      name: `Folder ${index + 1}`,
      position: index,
      ...overrides,
    }),
  );
};

/**
 * Create a complete folder structure for testing
 */
export const createTestFolderStructure = (workspaceId: string, userId: string): Folder[] => {
  const folders: Folder[] = [];

  // Root folders
  const documents = createRootFolder(workspaceId, {
    name: 'Documents',
    icon: '📄',
    position: 0,
    createdBy: userId,
  });
  folders.push(documents);

  const projects = createRootFolder(workspaceId, {
    name: 'Projects',
    icon: '📁',
    position: 1,
    createdBy: userId,
  });
  folders.push(projects);

  const archive = createRootFolder(workspaceId, {
    name: 'Archive',
    icon: '🗄️',
    position: 2,
    isExpanded: false,
    createdBy: userId,
  });
  folders.push(archive);

  // Child folders under Documents
  const drafts = createChildFolder(documents, {
    name: 'Drafts',
    icon: '✏️',
    position: 0,
    createdBy: userId,
  });
  folders.push(drafts);

  const final = createChildFolder(documents, {
    name: 'Final',
    icon: '✅',
    position: 1,
    createdBy: userId,
  });
  folders.push(final);

  // Child folders under Projects
  const activeProjects = createChildFolder(projects, {
    name: 'Active',
    icon: '🚀',
    position: 0,
    createdBy: userId,
  });
  folders.push(activeProjects);

  const completedProjects = createChildFolder(projects, {
    name: 'Completed',
    icon: '🎉',
    position: 1,
    createdBy: userId,
  });
  folders.push(completedProjects);

  // Nested folder under Active Projects
  const project1 = createChildFolder(activeProjects, {
    name: 'Project Alpha',
    color: '#FF5733',
    position: 0,
    createdBy: userId,
  });
  folders.push(project1);

  return folders;
};

/**
 * Folder factory builder for fluent API
 */
export class FolderFactory {
  private folder: Partial<Folder> = {};
  private parentFolder?: Folder;

  static create(): FolderFactory {
    return new FolderFactory();
  }

  withId(id: string): FolderFactory {
    this.folder.id = id;
    return this;
  }

  withName(name: string): FolderFactory {
    this.folder.name = name;
    return this;
  }

  inWorkspace(workspaceId: string): FolderFactory {
    this.folder.workspaceId = workspaceId;
    return this;
  }

  withParent(parent: Folder): FolderFactory {
    this.parentFolder = parent;
    this.folder.parentId = parent.id;
    this.folder.workspaceId = parent.workspaceId;
    this.folder.path = parent.path === '/' ? `/${parent.id}/` : `${parent.path}${parent.id}/`;
    this.folder.depth = parent.depth + 1;
    return this;
  }

  atPosition(position: number): FolderFactory {
    this.folder.position = position;
    return this;
  }

  withIcon(icon: string): FolderFactory {
    this.folder.icon = icon;
    return this;
  }

  withColor(color: string): FolderFactory {
    this.folder.color = color;
    return this;
  }

  collapsed(): FolderFactory {
    this.folder.isExpanded = false;
    return this;
  }

  expanded(): FolderFactory {
    this.folder.isExpanded = true;
    return this;
  }

  createdBy(userId: string): FolderFactory {
    this.folder.createdBy = userId;
    return this;
  }

  archived(): FolderFactory {
    this.folder.isArchived = true;
    return this;
  }

  deleted(): FolderFactory {
    this.folder.deletedAt = new Date();
    return this;
  }

  build(): Folder {
    if (this.parentFolder) {
      return createChildFolder(this.parentFolder, this.folder);
    }
    return createFolder(this.folder);
  }

  buildMany(count: number): Folder[] {
    return Array.from({ length: count }, (_, i) => {
      const folder = this.build();
      folder.name = `${this.folder.name ?? 'Folder'} ${i + 1}`;
      folder.position = i;
      return folder;
    });
  }

  buildNested(depth: number): Folder[] {
    if (!this.folder.workspaceId) {
      throw new Error('Workspace ID is required for nested folders');
    }
    return createNestedFolders(this.folder.workspaceId, depth, this.folder);
  }
}

export default {
  createFolder,
  createRootFolder,
  createChildFolder,
  createNestedFolders,
  createFolderTree,
  createFolderWithIcon,
  createColoredFolder,
  createArchivedFolder,
  createDeletedFolder,
  createSiblingFolders,
  createTestFolderStructure,
  FolderFactory,
};
