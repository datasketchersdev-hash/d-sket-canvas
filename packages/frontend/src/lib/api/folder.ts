/**
 * Folder API
 * API functions for folder CRUD and tree operations
 */

import { api } from './client';
import type {
  Folder,
  FolderTreeNode,
  CreateFolderDto,
  UpdateFolderDto,
  MoveFolderDto,
} from '@/types';

// ============================================================================
// Response Types (aligned with backend DTOs)
// ============================================================================

/**
 * Backend returns entities directly, not wrapped in objects
 */

interface CanvasSummary {
  id: string;
  name: string;
  thumbnailUrl?: string;
  updatedAt: string;
}

interface FolderChildrenResponse {
  folders: Folder[];
  canvases: CanvasSummary[];
}

interface FolderSearchResponse {
  items: Folder[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface CanvasResponse {
  canvas: {
    id: string;
    name: string;
    folderId: string | null;
  };
}

// ============================================================================
// Folder CRUD Operations
// ============================================================================

/**
 * Create a new folder
 * Backend returns FolderResponseDto directly (not wrapped)
 * @param workspaceId - Workspace ID
 * @param dto - Create folder data
 * @returns Created folder
 */
export async function createFolder(
  workspaceId: string,
  dto: CreateFolderDto
): Promise<Folder> {
  return api.post<Folder>(`/workspaces/${workspaceId}/folders`, dto);
}

/**
 * Get folder tree for a workspace
 * Backend returns FolderTreeNodeDto[] directly (not wrapped)
 * @param workspaceId - Workspace ID
 * @returns Folder tree structure
 */
export async function getFolderTree(
  workspaceId: string
): Promise<FolderTreeNode[]> {
  return api.get<FolderTreeNode[]>(`/workspaces/${workspaceId}/folders`);
}

/**
 * Get a single folder by ID
 * Backend returns FolderResponseDto directly (not wrapped)
 * @param folderId - Folder ID
 * @returns Folder data
 */
export async function getFolder(folderId: string): Promise<Folder> {
  return api.get<Folder>(`/folders/${folderId}`);
}

/**
 * Update a folder
 * Backend returns FolderResponseDto directly (not wrapped)
 * @param folderId - Folder ID
 * @param dto - Update folder data
 * @returns Updated folder
 */
export async function updateFolder(
  folderId: string,
  dto: UpdateFolderDto
): Promise<Folder> {
  return api.patch<Folder>(`/folders/${folderId}`, dto);
}

/**
 * Soft delete a folder (move to trash)
 * @param folderId - Folder ID
 */
export async function deleteFolder(folderId: string): Promise<void> {
  await api.delete(`/folders/${folderId}`);
}

/**
 * Permanently delete a folder
 * @param folderId - Folder ID
 */
export async function deleteFolderPermanently(folderId: string): Promise<void> {
  await api.delete(`/folders/${folderId}/permanent`);
}

// ============================================================================
// Tree Operations
// ============================================================================

/**
 * Get children of a folder (subfolders and canvases)
 * Backend returns { folders: FolderResponseDto[], canvases: CanvasSummaryDto[] }
 * @param folderId - Folder ID
 * @returns Object with folders and canvases arrays
 */
export async function getFolderChildren(
  folderId: string
): Promise<FolderChildrenResponse> {
  return api.get<FolderChildrenResponse>(`/folders/${folderId}/children`);
}

/**
 * Get ancestor folders (breadcrumb path)
 * Backend returns FolderBreadcrumbDto[] directly (not wrapped)
 * @param folderId - Folder ID
 * @returns Array of ancestor folders from root to parent
 */
export async function getFolderAncestors(folderId: string): Promise<Folder[]> {
  return api.get<Folder[]>(`/folders/${folderId}/ancestors`);
}

/**
 * Move a folder to a new parent
 * Backend returns FolderResponseDto directly (not wrapped)
 * @param folderId - Folder ID to move
 * @param dto - Move folder data
 * @returns Updated folder
 */
export async function moveFolder(
  folderId: string,
  dto: MoveFolderDto
): Promise<Folder> {
  return api.post<Folder>(`/folders/${folderId}/move`, dto);
}

/**
 * Reorder a folder within its parent
 * @param folderId - Folder ID
 * @param position - New position index
 */
export async function reorderFolder(
  folderId: string,
  position: number
): Promise<void> {
  await api.post(`/folders/${folderId}/reorder`, { newPosition: position });
}

// ============================================================================
// Canvas in Folder Operations
// ============================================================================

/**
 * Move a canvas to a folder
 * @param canvasId - Canvas ID
 * @param folderId - Target folder ID (null for root)
 * @returns Updated canvas
 */
export async function moveCanvasToFolder(
  canvasId: string,
  folderId: string | null
): Promise<CanvasResponse['canvas']> {
  const response = await api.post<CanvasResponse>(
    `/canvas/${canvasId}/move-to-folder`,
    { folderId }
  );
  return response.canvas;
}

/**
 * Reorder a canvas within its folder
 * @param canvasId - Canvas ID
 * @param position - New position index
 */
export async function reorderCanvas(
  canvasId: string,
  position: number
): Promise<void> {
  await api.post(`/canvas/${canvasId}/reorder`, { newPosition: position });
}

// ============================================================================
// Root Items
// ============================================================================

/**
 * Get root level items for a workspace (folders + canvases at root)
 * @param workspaceId - Workspace ID
 * @returns Object with folders and canvases arrays
 */
export async function getRootItems(
  workspaceId: string
): Promise<FolderChildrenResponse> {
  return api.get<FolderChildrenResponse>(`/workspaces/${workspaceId}/folders/root`);
}

// ============================================================================
// Search Operations
// ============================================================================

/**
 * Search folders in a workspace
 * Backend uses query parameters (FolderSearchQueryDto) not headers
 * Backend returns { items: [...], total, page, limit, totalPages }
 * @param workspaceId - Workspace ID
 * @param query - Search query
 * @param page - Page number (default: 1)
 * @param limit - Items per page (default: 20)
 * @returns Paginated search results
 */
export async function searchFolders(
  workspaceId: string,
  query: string,
  page: number = 1,
  limit: number = 20
): Promise<FolderSearchResponse> {
  const params = new URLSearchParams({
    q: query,
    page: page.toString(),
    limit: limit.toString(),
  });
  return api.get<FolderSearchResponse>(
    `/workspaces/${workspaceId}/folders/search?${params.toString()}`
  );
}

// ============================================================================
// Folder API namespace
// ============================================================================

export const folderApi = {
  // CRUD
  createFolder,
  getFolderTree,
  getFolder,
  updateFolder,
  deleteFolder,
  deleteFolderPermanently,

  // Tree Operations
  getFolderChildren,
  getFolderAncestors,
  moveFolder,
  reorderFolder,

  // Root Items
  getRootItems,

  // Canvas Operations
  moveCanvasToFolder,
  reorderCanvas,

  // Search
  searchFolders,
};

export default folderApi;
