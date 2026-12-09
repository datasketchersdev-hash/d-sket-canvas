/**
 * AI Generation Slice
 * Handles SSE streaming, generation lifecycle, and placement.
 */

import type React from 'react';
import type { StateCreator } from 'zustand';

import { aiApi } from '@/lib/api/ai';
import { ApiError } from '@/lib/api/client';
import { trackAIGenerate } from '@/lib/analytics';
import {
  smartTransformNode,
  smartTransformEdge,
} from '@/lib/api/transformers';
import { getTempStreamingPosition } from '@/lib/ai/diagramLayout';
import { loggers } from '@/lib/logger';
import type { AIStore, AIGenerationState, AIGenerationActions } from './types';

const SSE_RECONNECT_CONFIG = {
  maxAttempts: 3,
  baseDelayMs: 1000,
  maxDelayMs: 10000,
};

// ── #1069: Non-serializable values kept outside the store ─────────────────────
// EventSource and setTimeout IDs cannot be JSON-serialized by devtools.
// Storing them in Zustand state also triggers spurious re-renders on set().
// Module-level variables are safe because there is only one AI store instance.
let _eventSource: { close: () => void } | null = null;
let _sseReconnectTimeoutId: ReturnType<typeof setTimeout> | null = null;

export function closeEventSource() {
  if (_eventSource) {
    _eventSource.close();
    _eventSource = null;
  }
}

export function clearReconnectTimeout() {
  if (_sseReconnectTimeoutId !== null) {
    clearTimeout(_sseReconnectTimeoutId);
    _sseReconnectTimeoutId = null;
  }
}

export const generationInitialState: AIGenerationState = {
  isGenerating: false,
  currentTaskId: null,
  progress: 0,
  currentStep: '',
  generatedNodes: [],
  generatedEdges: [],
  error: null,
  isUpgradeRequired: false,
  diagramType: null,
  sseReconnectAttempts: 0,
  lastSeq: -1,
  placementOffset: { x: 0, y: 0 },
};

export const createGenerationSlice: StateCreator<
  AIStore,
  [['zustand/devtools', never]],
  [],
  AIGenerationState & AIGenerationActions
> = (set, get) => ({
  ...generationInitialState,

  startGeneration: async (prompt, options) => {
    const { isGenerating } = get();

    // FE-AI-STUCK-001: isGenerating stuck 방지 — 기존 연결 정리 후 재시작
    if (isGenerating) {
      loggers.ai.warn('[FE-AI-STUCK-001] isGenerating stuck detected — force-resetting and retrying');
    }

    closeEventSource();
    clearReconnectTimeout();

    // Placement offset: callers (AIGenerateInline) compute viewport-aware offset.
    // Fallback (0,0) is safe — useAIGeneration.handleAIGenerationComplete
    // recomputes the final offset from current canvas state before committing.
    const placementOffset = options.placementOffset ?? { x: 0, y: 0 };

    set({
      isGenerating: true,
      isUpgradeRequired: false,
      progress: 0,
      currentStep: 'Initializing...',
      generatedNodes: [],
      generatedEdges: [],
      error: null,
      sseReconnectAttempts: 0,
      lastSeq: -1,
      placementOffset,
      diagramType: options.diagramType ?? null,
    });

    try {
      const generateSignal = AbortSignal.timeout(30_000);
      const response = await aiApi.generate({
        prompt,
        diagramType: options.diagramType,
        style: options.style,
        maxNodes: options.maxNodes,
        canvasId: options.canvasId,
        language: options.language,
        provider: options.provider,
        model: options.model,
        detailLevel: options.detailLevel,
      }, generateSignal);

      set({
        currentTaskId: response.taskId,
        estimatedCredits: response.estimatedCredits,
      });
      trackAIGenerate(options.diagramType ?? 'auto');

      // Connect to SSE with reconnection support
      const connectSSE = (taskId: string, lastSeq?: number) => {
        const es = aiApi.streamProgress(
          taskId,
          (data) => {
            set({ sseReconnectAttempts: 0 });
            get().handleSSEMessage(data);
          },
          (error) => {
            const state = get();
            const { currentTaskId, isGenerating, sseReconnectAttempts, lastSeq: currentLastSeq } = state;

            if (isGenerating && currentTaskId === taskId) {
              if (sseReconnectAttempts < SSE_RECONNECT_CONFIG.maxAttempts) {
                const delay = Math.min(
                  SSE_RECONNECT_CONFIG.baseDelayMs * Math.pow(2, sseReconnectAttempts),
                  SSE_RECONNECT_CONFIG.maxDelayMs
                );

                loggers.ai.warn(
                  `SSE connection lost. Reconnecting in ${delay}ms (attempt ${sseReconnectAttempts + 1}/${SSE_RECONNECT_CONFIG.maxAttempts}, lastSeq=${currentLastSeq})`
                );

                set({
                  currentStep: 'Reconnecting...',
                  sseReconnectAttempts: sseReconnectAttempts + 1,
                });

                _sseReconnectTimeoutId = setTimeout(() => {
                  const currentState = get();
                  if (currentState.isGenerating && currentState.currentTaskId === taskId) {
                    closeEventSource();
                    connectSSE(taskId, currentState.lastSeq >= 0 ? currentState.lastSeq : undefined);
                  }
                }, delay);
              } else {
                loggers.ai.error('SSE reconnection failed after max attempts:', error);
                closeEventSource();
                clearReconnectTimeout();
                set({
                  error: 'Connection lost. Please try again.',
                  isGenerating: false,
                });
              }
            } else {
              closeEventSource();
            }
          },
          lastSeq,
        );

        _eventSource = es;
      };

      connectSSE(response.taskId);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        loggers.ai.warn('[startGeneration] 403 — upgrade required');
        set({ isUpgradeRequired: true, isGenerating: false, currentTaskId: null });
        return;
      }
      const isAbortError = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      const message = isAbortError
        ? '요청 시간이 초과되었습니다. 다시 시도해주세요.'
        : (error instanceof Error ? error.message : 'Failed to start generation');
      loggers.ai.error('[startGeneration] failed:', { isAbortError, message });
      set({
        error: message,
        isGenerating: false,
        currentTaskId: null,
      });
      throw error;
    }
  },

  cancelGeneration: async () => {
    const { currentTaskId } = get();

    closeEventSource();
    clearReconnectTimeout();

    if (currentTaskId) {
      try {
        await aiApi.cancel(currentTaskId);
      } catch (error) {
        loggers.ai.error('Failed to cancel generation:', error);
      }
    }

    set({
      isGenerating: false,
      currentTaskId: null,
      progress: 0,
      currentStep: '',
      error: null,
      sseReconnectAttempts: 0,
      lastSeq: -1,
      placementOffset: { x: 0, y: 0 },
    });
  },

  clearGeneration: () => {
    closeEventSource();
    clearReconnectTimeout();

    set({
      isGenerating: false,
      currentTaskId: null,
      progress: 0,
      currentStep: '',
      generatedNodes: [],
      generatedEdges: [],
      error: null,
      sseReconnectAttempts: 0,
      lastSeq: -1,
      // fix/aireview-modal-stuck: Reject All was leaving isReviewMode=true
      // clearGeneration always resets review state regardless of which slice owns it
      isReviewMode: false,
      acceptedNodeIds: new Set(),
    });
  },

  setProgress: (progress, step?) => {
    set((state) => ({
      progress,
      currentStep: step ?? state.currentStep,
    }));
  },

  addGeneratedNode: (node) => {
    set((state) => ({
      generatedNodes: [...state.generatedNodes, node],
    }));
  },

  addGeneratedEdge: (edge) => {
    set((state) => ({
      generatedEdges: [...state.generatedEdges, edge],
    }));
  },

  setError: (error) => {
    set({ error });
  },

  handleSSEMessage: (data) => {
    // #950: Dedup events using seq
    const seq = (data as { seq?: number }).seq;
    if (data.type !== 'catchup' && seq !== undefined) {
      const currentLastSeq = get().lastSeq;
      if (seq <= currentLastSeq) {
        loggers.ai.debug(`[#950] Skipping duplicate event seq=${seq} (lastSeq=${currentLastSeq})`);
        return;
      }
      set({ lastSeq: seq });
    }

    switch (data.type) {
      case 'catchup': {
        try {
          const catchupNodes = data.catchupNodes.map(smartTransformNode);
          const catchupEdges = data.catchupEdges.map(smartTransformEdge);
          loggers.ai.info(
            `[#950] Catchup received: ${catchupNodes.length} nodes, ${catchupEdges.length} edges, seq=${data.seq}`
          );
          set({
            generatedNodes: catchupNodes,
            generatedEdges: catchupEdges,
            lastSeq: data.seq,
          });
        } catch (error) {
          loggers.ai.error('[#950] Failed to process catchup:', error);
        }
        break;
      }

      case 'progress': {
        const clampedProgress = Math.max(0, Math.min(100, data.progress ?? 0));
        set({
          progress: clampedProgress,
          currentStep: data.step || '',
        });
        break;
      }

      case 'node': {
        try {
          const transformedNode = smartTransformNode(data.node);
          const hasPosition = transformedNode.position.x !== 0 || transformedNode.position.y !== 0;
          const state = get();
          const nodeIndex = state.generatedNodes.length;
          const positioned = hasPosition
            ? transformedNode
            : {
                ...transformedNode,
                position: getTempStreamingPosition(nodeIndex, state.diagramType),
              };
          // #1059: Add staggered entrance delay for progressive render animation
          const withAnimation = {
            ...positioned,
            style: { ...(positioned.style || {}), '--ai-enter-delay': `${nodeIndex * 80}ms` } as React.CSSProperties,
            className: `${positioned.className || ''} ai-stream-enter`.trim(),
          };
          set((s) => ({
            generatedNodes: [...s.generatedNodes, withAnimation],
          }));
        } catch (error) {
          loggers.ai.error('Failed to transform node:', error, data.node);
        }
        break;
      }

      case 'edge': {
        try {
          const transformedEdge = smartTransformEdge(data.edge);
          set((state) => ({
            generatedEdges: [...state.generatedEdges, transformedEdge],
          }));
        } catch (error) {
          loggers.ai.error('Failed to transform edge:', error, data.edge);
        }
        break;
      }

      case 'complete': {
        closeEventSource();
        try {
          const resultNodes = data.result.nodes.map(smartTransformNode);
          const resultEdges = data.result.edges.map(smartTransformEdge);

          // #1059: Merge final results with streamed nodes to avoid flicker.
          // Use the complete result's positions (backend applies layout) but
          // preserve streaming animation classes for visual continuity.
          const { generatedNodes: streamedNodes } = get();
          const streamedById = new Map(streamedNodes.map((n) => [n.id, n]));

          const mergedNodes = resultNodes.map((finalNode) => {
            const streamed = streamedById.get(finalNode.id);
            // Keep the streamed node's animation class, update position to final layout
            return streamed
              ? { ...finalNode, className: streamed.className, style: streamed.style }
              : finalNode;
          });

          set({
            isGenerating: false,
            progress: 100,
            currentStep: 'Complete',
            generatedNodes: mergedNodes,
            generatedEdges: resultEdges,
            currentTaskId: null,
          });
        } catch (error) {
          loggers.ai.error('Failed to transform complete result:', error);
          set({
            isGenerating: false,
            progress: 100,
            currentStep: 'Complete',
            currentTaskId: null,
          });
        }
        get().fetchBalance();
        break;
      }

      case 'error':
        closeEventSource();
        set({
          isGenerating: false,
          error: data.error || 'Generation failed',
          currentTaskId: null,
          progress: 0,
        });
        break;
    }
  },
});
