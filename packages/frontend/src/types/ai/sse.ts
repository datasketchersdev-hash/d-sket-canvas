/**
 * AI SSE Streaming Types — Server-Sent Events for real-time generation progress
 */

import type { CanvasNode, CanvasEdge } from '../canvas';
import type { GeneratedCanvas } from './generation';

/**
 * SSE event types for streaming progress
 */
export type SSEEventType = 'progress' | 'node' | 'edge' | 'complete' | 'error' | 'catchup';

/**
 * SSE progress event data
 */
export interface SSEProgressData {
  type: 'progress';
  /** #950: Sequence number for dedup on reconnect */
  seq?: number;
  progress: number;
  step: string;
  nodesCreated: number;
  edgesCreated: number;
}

/**
 * SSE node event data
 */
export interface SSENodeData {
  type: 'node';
  /** #950: Sequence number for dedup on reconnect */
  seq?: number;
  node: CanvasNode;
}

/**
 * SSE edge event data
 */
export interface SSEEdgeData {
  type: 'edge';
  /** #950: Sequence number for dedup on reconnect */
  seq?: number;
  edge: CanvasEdge;
}

/**
 * SSE thinking event data (chat mode — streaming internal reasoning text)
 */
export interface SSEThinkingData {
  type: 'thinking';
  content: string;
}

/**
 * SSE complete event data
 */
export interface SSECompleteData {
  type: 'complete';
  result: GeneratedCanvas;
  /** Chat mode: plain text summary instead of nodes/edges */
  summary?: string;
}

/**
 * SSE error event data
 */
export interface SSEErrorData {
  type: 'error';
  error: string;
  code?: string;
}

/**
 * #950: SSE catchup event — sent on reconnect to restore partial generation state.
 * Contains all nodes/edges generated so far and the current sequence number.
 * FE should replace its partial generatedNodes/generatedEdges with this data.
 */
export interface SSECatchupData {
  type: 'catchup';
  /** Current sequence number at the time catchup was generated */
  seq: number;
  catchupNodes: CanvasNode[];
  catchupEdges: CanvasEdge[];
}

/**
 * Union type for all SSE event data
 * All event types may include an optional `seq` field for deduplication on reconnect.
 */
export type SSEEventData =
  | SSEProgressData
  | SSENodeData
  | SSEEdgeData
  | SSEThinkingData
  | SSECompleteData
  | SSEErrorData
  | SSECatchupData;

/**
 * Generic SSE event wrapper
 */
export interface SSEEvent<T extends SSEEventData = SSEEventData> {
  data: T;
}

/**
 * Patch for a single edge field (partial update during streaming)
 */
export interface SSEEdgePatch {
  id: string;
  source?: string;
  target?: string;
  label?: string;
}
