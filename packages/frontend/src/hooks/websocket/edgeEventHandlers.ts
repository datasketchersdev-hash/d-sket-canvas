/**
 * Edge event handlers for WebSocket
 * Handles edge:created, edge:updated, edge:deleted events
 */

import { loggers } from '@/lib/logger';
import { useCanvasStore, setSkipHistory } from '@/store/canvasStore';
import { useCollaborationStore } from '@/store/collaborationStore';
import { smartTransformEdge, needsEdgeTransformation } from '@/lib/api/transformers';
import type { CanvasEdge } from '@/types';

const log = loggers.websocket;

export interface EdgeEventHandlerDeps {
  userId: string | undefined;
}

/**
 * Returns handler functions for edge-level broadcast events.
 *
 * edge:created additionally guards against orphaned edges: if either endpoint
 * node is not yet present in the store the edge is silently dropped.  This
 * mirrors the FE-CANVAS-CRASH-001 guard inside applyRemoteOperation.
 */
export function createEdgeEventHandlers({ userId }: EdgeEventHandlerDeps) {
  function handleEdgeCreated(data: {
    userId: string;
    version: number;
    edge: unknown;
  }) {
    if (data.userId === userId) return;
    log.debug('edge:created from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      const { nodes: currentNodes } = useCanvasStore.getState();
      const transformedEdge = smartTransformEdge(data.edge);
      if (
        !currentNodes.some((n) => n.id === transformedEdge.source) ||
        !currentNodes.some((n) => n.id === transformedEdge.target)
      ) {
        log.warn('[edge:created] Skipping edge — endpoint node missing', {
          source: transformedEdge.source,
          target: transformedEdge.target,
        });
        return;
      }
      useCanvasStore.getState().addEdge(transformedEdge);
    } finally {
      setSkipHistory(false);
    }
  }

  function handleEdgeUpdated(data: {
    userId: string;
    version: number;
    edge: { id: string } & Record<string, unknown>;
  }) {
    if (data.userId === userId) return;
    log.debug('edge:updated from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      if (needsEdgeTransformation(data.edge)) {
        useCanvasStore.getState().updateEdge(data.edge.id, smartTransformEdge(data.edge));
      } else {
        useCanvasStore.getState().updateEdge(data.edge.id, data.edge as CanvasEdge);
      }
    } finally {
      setSkipHistory(false);
    }
  }

  function handleEdgeDeleted(data: {
    userId: string;
    version: number;
    edgeId: string;
  }) {
    if (data.userId === userId) return;
    log.debug('edge:deleted from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      useCanvasStore.getState().deleteEdge(data.edgeId);
    } finally {
      setSkipHistory(false);
    }
  }

  return {
    handleEdgeCreated,
    handleEdgeUpdated,
    handleEdgeDeleted,
  };
}
