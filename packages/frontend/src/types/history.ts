/**
 * History Types
 * Types for undo/redo history management
 */

import type { CanvasNode, CanvasEdge } from './canvas';
import type { Viewport } from '@xyflow/react';

/**
 * Operation types for history tracking
 */
export type HistoryOperationType =
  | 'node:create'
  | 'node:update'
  | 'node:delete'
  | 'node:move'
  | 'edge:create'
  | 'edge:update'
  | 'edge:delete'
  | 'canvas:update'
  | 'batch';

/**
 * Data structure for history entries
 */
export interface HistoryData {
  before: unknown;
  after: unknown;
  affectedIds?: string[];
  graphChange?: 'delete' | 'restore';
}

/**
 * History entry representing a single operation
 */
export interface HistoryEntry {
  id: string;
  type: HistoryOperationType;
  timestamp: number;
  userId: string;
  userName: string;
  description: string;
  data: HistoryData;
  canvasVersion: number;
}

/**
 * Parameters for fetching canvas history from server
 */
export interface CanvasHistoryParams {
  page?: number;
  limit?: number;
  userId?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Canvas snapshot at a specific version
 */
export interface CanvasSnapshot {
  version: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
  createdAt: string;
}

/**
 * Paginated history list response
 */
export interface HistoryList {
  entries: HistoryEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

/**
 * Result of undo operation
 */
export interface UndoResult {
  success: boolean;
  entry?: HistoryEntry;
  currentVersion: number;
  message?: string;
}

/**
 * Result of redo operation
 */
export interface RedoResult {
  success: boolean;
  entry?: HistoryEntry;
  currentVersion: number;
  message?: string;
}

/**
 * Result of restore operation
 */
export interface RestoreResult {
  success: boolean;
  version: number;
  snapshot: CanvasSnapshot;
  message?: string;
}

/**
 * History entry input (without auto-generated fields)
 */
export type HistoryEntryInput = Omit<HistoryEntry, 'id' | 'timestamp'>;

/**
 * Get operation label for display
 */
export function getOperationLabel(type: HistoryOperationType): string {
  const labels: Record<HistoryOperationType, string> = {
    'node:create': 'Created node',
    'node:update': 'Updated node',
    'node:delete': 'Deleted node',
    'node:move': 'Moved node',
    'edge:create': 'Created connection',
    'edge:update': 'Updated connection',
    'edge:delete': 'Deleted connection',
    'canvas:update': 'Updated canvas',
    'batch': 'Multiple changes',
  };
  return labels[type] || 'Unknown operation';
}

/**
 * Get operation icon color class
 */
export function getOperationColor(type: HistoryOperationType): string {
  const colors: Record<HistoryOperationType, string> = {
    'node:create': 'text-green-500',
    'node:update': 'text-blue-500',
    'node:delete': 'text-red-500',
    'node:move': 'text-purple-500',
    'edge:create': 'text-green-500',
    'edge:update': 'text-blue-500',
    'edge:delete': 'text-red-500',
    'canvas:update': 'text-gray-500',
    'batch': 'text-orange-500',
  };
  return colors[type] || 'text-gray-500';
}
