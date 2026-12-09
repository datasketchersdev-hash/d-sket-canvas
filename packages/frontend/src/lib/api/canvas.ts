/**
 * Canvas API
 * API functions for canvas CRUD operations
 */

import { api } from './client';
import { buildQueryString } from '@/lib/utils/buildQueryString';
import {
  smartTransformNode,
  smartTransformEdge,
  toJSONCanvasNode,
  toJSONCanvasEdge,
} from './transformers';

import { trackCreateCanvas } from '@/lib/analytics';
import type {
  CanvasDocument,
  CanvasListItem,
  CanvasNode,
  CanvasEdge,
  CanvasSettings,
} from '@/types';
import type { Viewport } from '@xyflow/react';
import type { JSONCanvasFormat } from './transformers';

/**
 * Canvas list query parameters
 */
export interface CanvasListParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: 'name' | 'createdAt' | 'updatedAt';
  sortOrder?: 'ASC' | 'DESC';
  folderId?: string | null;
}

/**
 * Canvas create/update payload
 */
export interface CanvasPayload {
  name: string;
  description?: string | null; // Allow null to match backend
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
  settings: CanvasSettings;
  isPublic?: boolean;
  folderId?: string | null;
}

/**
 * Pagination metadata from backend
 */
export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

/**
 * Canvas list API response (matches backend CanvasListDto)
 */
export interface CanvasListResponse {
  items: CanvasListItem[];
  meta: PaginationMeta;
}

/**
 * Get list of canvases with pagination
 * @param params - Query parameters for filtering and pagination
 * @returns Paginated list of canvases
 */
export async function getCanvases(params: CanvasListParams = {}): Promise<CanvasListResponse> {
  // #838: buildQueryString 유틸 사용
  const qs = buildQueryString({
    page: params.page,
    limit: params.limit,
    search: params.search,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
    ...(params.folderId !== undefined ? { folderId: params.folderId ?? 'null' } : {}),
  });
  return api.get<CanvasListResponse>(`/canvas${qs}`);
}

/**
 * Get a single canvas by ID
 * @param id - Canvas ID
 * @returns Canvas document with React Flow formatted nodes/edges
 */
export async function getCanvas(id: string, signal?: AbortSignal): Promise<CanvasDocument> {
  const canvas = await api.get<CanvasDocument>(`/canvas/${id}`, { signal });

  // Smart transform handles both JSON Canvas and React Flow formats
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Create canvas request payload (matches backend CreateCanvasDto)
 */
export interface CreateCanvasPayload {
  name: string;
  description?: string;
  folderId?: string;
  nodes?: CanvasNode[];
  edges?: CanvasEdge[];
}

/**
 * Create a new canvas
 * @param data - Canvas creation payload
 * @returns Created canvas document with React Flow formatted nodes/edges
 */
export async function createCanvas(data: Partial<CreateCanvasPayload>): Promise<CanvasDocument> {
  const payload: Record<string, unknown> = {
    name: data.name ?? 'Untitled Canvas',
    description: data.description,
    folderId: data.folderId,
    // Convert React Flow format to JSON Canvas format for backend API
    nodes: data.nodes?.map(toJSONCanvasNode),
    edges: data.edges?.map(toJSONCanvasEdge),
  };

  // Remove undefined fields
  const cleanPayload = Object.fromEntries(
    Object.entries(payload).filter(([_, v]) => v !== undefined)
  );

  const canvas = await api.post<CanvasDocument>('/canvas', cleanPayload);
  trackCreateCanvas('blank');

  // Convert JSON Canvas format to React Flow format
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

export async function claimGuestCanvas(data: Partial<CanvasPayload>): Promise<CanvasDocument> {
  const payload: Record<string, unknown> = {
    name: data.name ?? 'Guest Canvas',
    nodes: data.nodes?.map(toJSONCanvasNode) ?? [],
    edges: data.edges?.map(toJSONCanvasEdge) ?? [],
    viewport: data.viewport,
    settings: data.settings,
  };

  const canvas = await api.post<CanvasDocument>('/canvas/claim', payload);

  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Update an existing canvas
 * @param id - Canvas ID
 * @param data - Partial canvas payload
 * @returns Updated canvas document with React Flow formatted nodes/edges
 */
export async function updateCanvas(
  id: string,
  data: Partial<CanvasPayload>
): Promise<CanvasDocument> {
  // Convert React Flow format to JSON Canvas format for backend API
  const payload: Record<string, unknown> = { ...data };

  if (data.nodes) {
    payload.nodes = data.nodes.map(toJSONCanvasNode);
  }
  if (data.edges) {
    payload.edges = data.edges.map(toJSONCanvasEdge);
  }

  const canvas = await api.patch<CanvasDocument>(`/canvas/${id}`, payload);

  // Convert JSON Canvas format to React Flow format
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Delete a canvas
 * @param id - Canvas ID
 */
export async function deleteCanvas(id: string): Promise<void> {
  return api.delete(`/canvas/${id}`);
}

/**
 * Duplicate a canvas
 * @param id - Canvas ID to duplicate
 * @param newName - Optional new name for the duplicated canvas
 * @returns Duplicated canvas document with React Flow formatted nodes/edges
 */
export async function duplicateCanvas(id: string, newName?: string): Promise<CanvasDocument> {
  const canvas = await api.post<CanvasDocument>(`/canvas/${id}/duplicate`, { name: newName });

  // Convert JSON Canvas format to React Flow format
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Phase 3-B: 템플릿에서 캔버스 생성
 * POST /api/v1/canvas/from-template/:templateId
 */
export async function createFromTemplate(
  templateId: string,
  name?: string
): Promise<CanvasDocument> {
  const canvas = await api.post<CanvasDocument>(`/canvas/from-template/${templateId}`, {
    ...(name ? { name } : {}),
  });
  trackCreateCanvas('template');

  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Import canvas from JSON Canvas format
 * @param data - JSON Canvas data
 * @param name - Canvas name
 * @returns Created canvas document with React Flow formatted nodes/edges
 */
export async function importCanvas(
  data: JSONCanvasFormat,
  name?: string
): Promise<CanvasDocument> {
  const canvas = await api.post<CanvasDocument>('/canvas/import', { data, name });

  // Convert JSON Canvas format to React Flow format
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

/**
 * Share canvas (get or create public link)
 * @param id - Canvas ID
 * @returns Public share URL
 */
export async function shareCanvas(id: string): Promise<{ url: string; slug: string }> {
  return api.post<{ url: string; slug: string }>(`/canvas/${id}/share`);
}

/**
 * Unshare canvas (remove public access)
 * @param id - Canvas ID
 */
export async function unshareCanvas(id: string): Promise<void> {
  return api.delete(`/canvas/${id}/share`);
}

/**
 * Get canvas by public slug (for shared canvases)
 * @param slug - Public slug
 * @returns Canvas document (read-only) with React Flow formatted nodes/edges
 *
 * #562: Renamed from getSharedCanvas → getPublicCanvas to avoid naming conflict with
 * sharing.ts#getSharedCanvas (share-link token based, returns ShareViewerResponse).
 */
export async function getPublicCanvas(slug: string): Promise<CanvasDocument> {
  const canvas = await api.get<CanvasDocument>(`/shared/${slug}`, { skipAuth: true });

  // Convert JSON Canvas format to React Flow format
  return {
    ...canvas,
    nodes: canvas.nodes?.map(smartTransformNode) ?? [],
    edges: canvas.edges?.map(smartTransformEdge) ?? [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Link Preview API — LINK-PREVIEW-001 (BE commit 5657164)
// GET /canvas/link-preview?url=<encoded>
// ─────────────────────────────────────────────────────────────────────────────

export interface LinkPreviewResult {
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  url?: string;
}

export const linkPreviewApi = {
  /**
   * Fetch OG metadata for a URL via the BE proxy
   * (avoids CORS issues on the client side)
   */
  fetch: async (url: string): Promise<LinkPreviewResult> => {
    return api.get<LinkPreviewResult>(
      `/canvas/link-preview?url=${encodeURIComponent(url)}`
    );
  },
};

/**
 * Export canvas as a standalone HTML file and trigger browser download.
 * @param canvasId - Canvas UUID
 * @param canvasName - Canvas name used for the downloaded file name
 */
export async function downloadHtmlExport(canvasId: string, canvasName: string): Promise<void> {
  const html = await api.get<string>(`/canvas/${canvasId}/export/html`);
  const blob = new Blob([html], { type: 'text/html; charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${canvasName.replace(/[^\w\s-]/g, '').trim() || 'canvas'}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
