/**
 * History API Client
 * API client for server-side history operations
 */

import { api } from './client';
import type {
  HistoryList,
  CanvasHistoryParams,
  CanvasSnapshot,
  RestoreResult,
  UndoResult,
  RedoResult,
} from '@/types/history';

/**
 * History API endpoints
 */
export const historyApi = {
  /**
   * Get history list for a canvas
   */
  getHistory: async (canvasId: string, params?: CanvasHistoryParams): Promise<HistoryList> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.set('page', params.page.toString());
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    if (params?.userId) queryParams.set('userId', params.userId);
    if (params?.startDate) queryParams.set('startDate', params.startDate);
    if (params?.endDate) queryParams.set('endDate', params.endDate);

    const queryString = queryParams.toString();
    const endpoint = `/canvas/${canvasId}/history${queryString ? `?${queryString}` : ''}`;

    return api.get<HistoryList>(endpoint);
  },

  /**
   * Get snapshot at a specific version
   */
  getSnapshot: async (canvasId: string, version: number): Promise<CanvasSnapshot> => {
    return api.get<CanvasSnapshot>(`/canvas/${canvasId}/history/snapshot/${version}`);
  },

  /**
   * Restore canvas to a specific version
   */
  restore: async (canvasId: string, version: number): Promise<RestoreResult> => {
    return api.post<RestoreResult>(`/canvas/${canvasId}/history/restore/${version}`);
  },

  /**
   * Server-side undo operation
   */
  undo: async (canvasId: string): Promise<UndoResult> => {
    return api.post<UndoResult>(`/canvas/${canvasId}/history/undo`);
  },

  /**
   * Server-side redo operation
   */
  redo: async (canvasId: string): Promise<RedoResult> => {
    return api.post<RedoResult>(`/canvas/${canvasId}/history/redo`);
  },

  /**
   * Compare two versions
   */
  compare: async (
    canvasId: string,
    fromVersion: number,
    toVersion: number
  ): Promise<{
    from: CanvasSnapshot;
    to: CanvasSnapshot;
    changes: {
      addedNodes: string[];
      removedNodes: string[];
      modifiedNodes: string[];
      addedEdges: string[];
      removedEdges: string[];
      modifiedEdges: string[];
    };
  }> => {
    return api.get(`/canvas/${canvasId}/history/diff/${fromVersion}/${toVersion}`);
  },
};

export default historyApi;
