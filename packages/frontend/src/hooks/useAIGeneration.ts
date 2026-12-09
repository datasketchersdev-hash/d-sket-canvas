/**
 * useAIGeneration — AI 생성 프리뷰, 뷰포트 배치, fitView
 *
 * Editor.tsx에서 추출 (#67). AI 생성 관련 로직을 캡슐화:
 * - AI store 상태 연결 (isGenerating, generatedNodes/Edges, placementOffset)
 * - displayNodes/displayEdges 프리뷰 머지
 * - handleAIGenerationComplete (노드/엣지 변환, ID 맵핑, fitView)
 * - 생성 완료 감지 자동 커밋
 */

import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useAIStore,
  useIsGenerating,
  useIsUpgradeRequired,
  useGenerationStep,
  useGeneratedNodes,
  useGeneratedEdges,
  usePlacementOffset,
} from '@/store/aiStore';
import { generateId } from '@/lib/utils';
import { smartTransformNode, smartTransformEdge } from '@/lib/api/transformers';
import { computePlacementOffset } from '@/lib/ai/diagramLayout';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryKeys';
import { loggers } from '@/lib/logger';
import { toast } from '@/store/toastStore';
import type { CanvasNode, CanvasEdge, CanvasSettings, GeneratedCanvas } from '@/types';

const log = loggers.editor;

interface FitViewOptions {
  padding?: number;
  duration?: number;
  maxZoom?: number;
}

interface UseAIGenerationOptions {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  addNode: (data: Omit<CanvasNode, 'id'> & { id?: string }) => string | void;
  addEdge: (data: Partial<CanvasEdge> & Pick<CanvasEdge, 'source' | 'target'>) => string | void;
  fitView: (options?: FitViewOptions) => void;
  /** AI 생성 완료 시 호출 — `'ai'` 다이얼로그만 닫는다. useCanvasDialogs의 keyof 호환. */
  closeDialog: (key: 'ai') => void;
  /** #78: Update canvas settings (for saving diagramType) */
  updateSettings?: (settings: Partial<CanvasSettings>) => void;
}

export function useAIGeneration({
  nodes,
  edges,
  addNode,
  addEdge,
  fitView,
  closeDialog,
  updateSettings,
}: UseAIGenerationOptions) {
  const isGenerating = useIsGenerating();
  const isUpgradeRequired = useIsUpgradeRequired();
  const generationStep = useGenerationStep();
  const generatedNodes = useGeneratedNodes();
  const generatedEdges = useGeneratedEdges();
  const placementOffset = usePlacementOffset();
  const { cancelGeneration, clearGeneration } = useAIStore();
  const queryClient = useQueryClient();

  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const fitViewTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      cancelGeneration();
      if (fitViewTimeoutRef.current) clearTimeout(fitViewTimeoutRef.current);
      if (successToastTimeoutRef.current) clearTimeout(successToastTimeoutRef.current);
    };
  }, [cancelGeneration]);

  // ── Preview: merge canvas nodes with generating nodes ───────────────────
  const displayNodes = useMemo(() => {
    if (generatedNodes.length === 0) return nodes;

    const generatingNodesStyled = generatedNodes.map((node) => ({
      ...node,
      position: {
        x: node.position.x + placementOffset.x,
        y: node.position.y + placementOffset.y,
      },
      className: `${node.className || ''} ai-generating-node`.trim(),
      selectable: !isGenerating,
      draggable: !isGenerating,
    }));
    return [...nodes, ...generatingNodesStyled];
  }, [nodes, generatedNodes, isGenerating, placementOffset]);

  const displayEdges = useMemo(() => {
    if (generatedEdges.length === 0) return edges;

    const generatingEdgesStyled = generatedEdges.map((edge) => ({
      ...edge,
      className: `${edge.className || ''} ai-generating-edge`.trim(),
      selectable: !isGenerating,
    }));
    return [...edges, ...generatingEdgesStyled];
  }, [edges, generatedEdges, isGenerating]);

  // ── Commit generated canvas to store ────────────────────────────────────
  const handleAIGenerationComplete = useCallback(
    (result: GeneratedCanvas) => {
      try {
        const aiState = useAIStore.getState();
        const diagramType = aiState.diagramType;

        // #945: Transform nodes/edges from backend format
        const transformedNodes: CanvasNode[] = [];
        const transformedEdges: CanvasEdge[] = [];

        for (const node of result.nodes) {
          try {
            transformedNodes.push(smartTransformNode(node));
          } catch (err) {
            log.error('Failed to transform node:', err, node);
          }
        }
        for (const edge of result.edges) {
          try {
            transformedEdges.push(smartTransformEdge(edge));
          } catch (err) {
            log.error('Failed to transform edge:', err, edge);
          }
        }

        // BE already applies layout (SequenceLayout, TreeLayout, etc.)
        // FE only computes placement offset to avoid overlapping existing nodes
        const layoutedNodes = transformedNodes;
        const layoutedEdges = transformedEdges;

        const persisted =
          layoutedNodes.length > 0 &&
          layoutedNodes.every((node) => node.id.startsWith('ai-persisted-'));
        const offset = persisted
          ? { x: 0, y: 0 }
          : computePlacementOffset(layoutedNodes, nodes, diagramType);
        const existingNodeIds = new Set(nodes.map((node) => node.id));
        const existingEdgeIds = new Set(edges.map((edge) => edge.id));

        // Commit layouted nodes to canvas
        const idMap = new Map<string, string>();

        layoutedNodes.forEach((node, index) => {
          const newId = persisted ? node.id : generateId();
          idMap.set(node.id, newId);
          if (persisted && existingNodeIds.has(newId)) return;

          addNode({
            ...node,
            id: newId,
            position: {
              x: node.position.x + offset.x,
              y: node.position.y + offset.y,
            },
            // #941: 진입 애니메이션 (scale+opacity, stagger)
            // #942: AI 생성 구분 글로우 배지 (5s fade-out)
            className: 'ai-node-enter ai-generated-glow',
            style: { '--ai-enter-delay': `${index * 100}ms` } as React.CSSProperties,
            data: { ...node.data, aiGenerated: true },
          });
        });

        layoutedEdges.forEach((edge) => {
          if (persisted && existingEdgeIds.has(edge.id)) return;
          addEdge({
            ...edge,
            id: persisted ? edge.id : generateId(),
            source: idMap.get(edge.source) || edge.source,
            target: idMap.get(edge.target) || edge.target,
          });
        });

        clearGeneration();

        // #924: Invalidate usage dashboard data after AI generation (credits consumed)
        queryClient.invalidateQueries({ queryKey: queryKeys.subscription.usage() });
        queryClient.invalidateQueries({ queryKey: queryKeys.billing.summary() });

        // #78: Save detected diagramType to canvas settings
        if (updateSettings && diagramType) {
          updateSettings({ diagramType: diagramType as CanvasSettings['diagramType'] });
        }

        if (fitViewTimeoutRef.current) clearTimeout(fitViewTimeoutRef.current);
        fitViewTimeoutRef.current = setTimeout(() => {
          requestAnimationFrame(() => {
            fitView({ padding: 0.2, duration: 500, maxZoom: 1 });
          });
          fitViewTimeoutRef.current = null;
        }, 300);

        setShowSuccessToast(true);
        if (successToastTimeoutRef.current) clearTimeout(successToastTimeoutRef.current);
        successToastTimeoutRef.current = setTimeout(() => {
          setShowSuccessToast(false);
          successToastTimeoutRef.current = null;
        }, 3000);

        closeDialog('ai');
      } catch (err) {
        log.error('Failed to process AI generation result:', err);
        toast.error('AI 생성 결과를 캔버스에 배치하지 못했습니다. 다시 시도해 주세요.');
        clearGeneration();
      }
    },
    // `nodes`는 computePlacementOffset 에서 기존 캔버스 bounding box 계산에 사용
    // 누락 시 stale closure → 생성 완료 시점 캔버스 상태 반영 못함
    [
      addNode,
      addEdge,
      fitView,
      clearGeneration,
      closeDialog,
      updateSettings,
      nodes,
      edges,
      queryClient,
    ]
  );

  // ── #1284: Auto-commit all nodes on generation completion (no review panel) ─
  useEffect(() => {
    if (!isGenerating && generatedNodes.length > 0) {
      const { generatedNodes: allNodes, generatedEdges: allEdges } = useAIStore.getState();
      // clearGeneration first so this effect doesn't re-fire on re-render
      clearGeneration();
      handleAIGenerationComplete({
        nodes: allNodes,
        edges: allEdges,
        creditsUsed: 0,
      });
    }
  }, [isGenerating, generatedNodes.length, clearGeneration, handleAIGenerationComplete]);

  return {
    isGenerating,
    isUpgradeRequired,
    generationStep,
    generatedNodes,
    generatedEdges,
    cancelGeneration,
    clearGeneration,
    displayNodes,
    displayEdges,
    showSuccessToast,
  };
}
