/**
 * AI Review Slice
 * #947: Partial accept/reject of generated nodes
 */

import type { StateCreator } from 'zustand';
import type { AIStore, AIReviewState, AIReviewActions } from './types';

export const reviewInitialState: AIReviewState = {
  isReviewMode: false,
  acceptedNodeIds: new Set<string>(),
};

export const createReviewSlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AIReviewState & AIReviewActions
> = (set, get) => ({
  ...reviewInitialState,

  enterReviewMode: () => {
    const { generatedNodes } = get();
    set({
      isReviewMode: true,
      acceptedNodeIds: new Set(generatedNodes.map((n) => n.id)),
    });
  },

  toggleNodeAcceptance: (nodeId) => {
    const { acceptedNodeIds } = get();
    const next = new Set(acceptedNodeIds);
    if (next.has(nodeId)) {
      next.delete(nodeId);
    } else {
      next.add(nodeId);
    }
    set({ acceptedNodeIds: next });
  },

  acceptAllNodes: () => {
    const { generatedNodes } = get();
    set({ acceptedNodeIds: new Set(generatedNodes.map((n) => n.id)) });
  },

  rejectAllNodes: () => {
    set({ acceptedNodeIds: new Set() });
  },

  confirmAccepted: () => {
    const { generatedNodes, generatedEdges, acceptedNodeIds } = get();
    const acceptedNodes = generatedNodes.filter((n) => acceptedNodeIds.has(n.id));
    const acceptedEdges = generatedEdges.filter(
      (e) => acceptedNodeIds.has(e.source) && acceptedNodeIds.has(e.target),
    );
    set({
      generatedNodes: acceptedNodes,
      generatedEdges: acceptedEdges,
      isReviewMode: false,
      acceptedNodeIds: new Set(),
    });
  },
});
