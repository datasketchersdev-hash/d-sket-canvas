/**
 * Folder Types
 * Type definitions for folder and tree structures
 */

/**
 * Folder entity
 */
export interface Folder {
  id: string;
  workspaceId: string;
  name: string;
  path: string;
  parentId: string | null;
  depth: number;
  position: number;
  color?: string;
  icon?: string;
  isExpanded: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Canvas summary for tree view
 */
export interface CanvasSummary {
  id: string;
  name: string;
  thumbnailUrl?: string;
  updatedAt: Date;
}

/**
 * Folder tree node with children and canvases
 */
export interface FolderTreeNode extends Folder {
  children: FolderTreeNode[];
  canvases: CanvasSummary[];
}

/**
 * DTO for creating a folder
 */
export interface CreateFolderDto {
  name: string;
  parentId?: string;
  color?: string;
  icon?: string;
}

/**
 * DTO for updating a folder
 */
export interface UpdateFolderDto {
  name?: string;
  color?: string;
  icon?: string;
  isExpanded?: boolean;
}

/**
 * DTO for moving a folder
 */
export interface MoveFolderDto {
  targetParentId: string | null;
}

/**
 * Drag item types
 */
export type DragItemType = 'folder' | 'canvas';

/**
 * Drag item data
 */
export interface DragItem {
  type: DragItemType;
  id: string;
  name: string;
  parentId: string | null;
}

/**
 * Drop position for reordering
 */
export type DropPosition = 'before' | 'after' | 'inside';

/**
 * Drop target info
 */
export interface DropTarget {
  id: string;
  type: DragItemType | 'root';
  position: DropPosition;
}

/**
 * Folder colors (predefined palette)
 */
export const FOLDER_COLORS = [
  { id: 'default', name: 'Default', value: undefined },
  { id: 'red', name: 'Red', value: '#EF4444' },
  { id: 'orange', name: 'Orange', value: '#F97316' },
  { id: 'yellow', name: 'Yellow', value: '#EAB308' },
  { id: 'green', name: 'Green', value: '#22C55E' },
  { id: 'blue', name: 'Blue', value: '#3B82F6' },
  { id: 'purple', name: 'Purple', value: '#8B5CF6' },
  { id: 'pink', name: 'Pink', value: '#EC4899' },
] as const;

/**
 * Folder icons (emoji-based)
 */
export const FOLDER_ICONS = [
  { id: 'folder', name: 'Folder', value: undefined },
  { id: 'star', name: 'Star', value: 'star' },
  { id: 'heart', name: 'Heart', value: 'heart' },
  { id: 'bookmark', name: 'Bookmark', value: 'bookmark' },
  { id: 'flag', name: 'Flag', value: 'flag' },
  { id: 'archive', name: 'Archive', value: 'archive' },
  { id: 'inbox', name: 'Inbox', value: 'inbox' },
  { id: 'briefcase', name: 'Briefcase', value: 'briefcase' },
] as const;
