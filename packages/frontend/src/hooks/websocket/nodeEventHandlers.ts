/**
 * Node event handlers for WebSocket
 * Handles node:created, node:updated, node:deleted, node:moved events
 */

import { loggers } from '@/lib/logger';
import { useCanvasStore, setSkipHistory } from '@/store/canvasStore';
import { useCollaborationStore } from '@/store/collaborationStore';
import { smartTransformNode } from '@/lib/api/transformers';

const log = loggers.websocket;

export interface NodeEventHandlerDeps {
  userId: string | undefined;
}

/**
 * Returns handler functions for node-level broadcast events.
 *
 * All four events follow the same guard pattern:
 *   1. Skip if the event originated from the current user (already applied locally).
 *   2. Advance the server version counter.
 *   3. Apply the mutation to the canvas store with skipHistory=true so that
 *      remote operations never pollute the local undo stack.
 */
export function createNodeEventHandlers({ userId }: NodeEventHandlerDeps) {
  function handleNodeCreated(data: {
    userId: string;
    version: number;
    node: unknown;
  }) {
    if (data.userId === userId) return;
    log.debug('node:created from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      useCanvasStore.getState().addNode(smartTransformNode(data.node));
    } finally {
      setSkipHistory(false);
    }
  }

  function handleNodeUpdated(data: {
    userId: string;
    version: number;
    node: { id: string } & Record<string, unknown>;
  }) {
    if (data.userId === userId) return;
    log.debug('node:updated from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      useCanvasStore.getState().updateNode(data.node.id, data.node);
    } finally {
      setSkipHistory(false);
    }
  }

  function handleNodeDeleted(data: {
    userId: string;
    version: number;
    nodeId: string;
  }) {
    if (data.userId === userId) return;
    log.debug('node:deleted from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      useCanvasStore.getState().deleteNode(data.nodeId);
    } finally {
      setSkipHistory(false);
    }
  }

  function handleNodeMoved(data: {
    userId: string;
    version: number;
    nodeId: string;
    position: { x: number; y: number };
  }) {
    if (data.userId === userId) return;
    log.debug('node:moved from', data.userId);
    useCollaborationStore.getState().setServerVersion(data.version);
    setSkipHistory(true);
    try {
      useCanvasStore.getState().updateNode(data.nodeId, { position: data.position });
    } finally {
      setSkipHistory(false);
    }
  }

  return {
    handleNodeCreated,
    handleNodeUpdated,
    handleNodeDeleted,
    handleNodeMoved,
  };
}
