/**
 * MeetingEndDialog ViewModel
 *
 * 미팅 종료 후 결과(다이어그램/트랜스크립트/요약) 다이얼로그의 상태/핸들러.
 * 관계 추출(#952) 흐름 + 노드/엣지 추가 로직까지 흡수.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  useMeetingStore,
  useMeetingSummary,
  useMeetingTranscripts,
  useMeetingTitle,
  type MeetingSummary,
} from '@/store/meetingStore';
import { useCanvasStore, useCanvasActions } from '@/store/canvasStore';
import { meetingRelationApi, type RelationExtractionResult } from '@/lib/api/meeting';
import { generateId } from '@/lib/utils';
import type { CanvasColor, CanvasNodeType } from '@/types';

export interface UseMeetingEndDialogVMOptions {
  onClose: () => void;
  onFitView?: () => void;
}

export interface UseMeetingEndDialogVMResult {
  // 표시 메타
  title: string;
  summary: ReturnType<typeof useMeetingSummary>;
  transcripts: ReturnType<typeof useMeetingTranscripts>;
  structuringCount: number;
  creditsUsed: number;
  elapsedSeconds: number;
  canvasNodesCount: number;
  // 관계 추출 상태
  isExtracting: boolean;
  relationResult: RelationExtractionResult | null;
  extractionError: string | null;
  canCreateSummaryNodes: boolean;
  summaryNodesCreated: boolean;
  // 핸들러
  handleClose: () => void;
  handleFitView: () => void;
  handleCreateSummaryNodes: () => void;
  handleExtractRelations: () => Promise<void>;
  handleAcceptRelations: (
    suggestedNodes: RelationExtractionResult['suggestedNodes'],
    suggestedEdges: RelationExtractionResult['suggestedEdges'],
  ) => void;
  handleRejectRelations: () => void;
  closeRelationsPanel: () => void;
}

interface MeetingSummaryCanvasNode {
  type: CanvasNodeType;
  position: { x: number; y: number };
  width: number;
  height: number;
  style: { width: number; height: number };
  data: {
    type: CanvasNodeType;
    text: string;
    color?: CanvasColor;
    diagramRole: string;
  };
}

export function buildMeetingSummaryNodes(
  summary: MeetingSummary,
  options: { offsetX: number; offsetY: number },
): MeetingSummaryCanvasNode[] {
  const nodes: MeetingSummaryCanvasNode[] = [];
  let y = options.offsetY;

  if (summary.nextActions.length > 0) {
    const text = ['## Next Actions', '', ...summary.nextActions.map((item) => `- [ ] ${item}`)].join(
      '\n',
    );
    const height = Math.max(140, 92 + summary.nextActions.length * 28);
    nodes.push({
      type: 'markdown',
      position: { x: options.offsetX, y },
      width: 360,
      height,
      style: { width: 360, height },
      data: {
        type: 'markdown',
        text,
        color: '5',
        diagramRole: 'meeting-next-actions',
      },
    });
    y += height + 40;
  }

  for (const decision of summary.decisions) {
    nodes.push({
      type: 'flowchart-decision',
      position: { x: options.offsetX, y },
      width: 220,
      height: 110,
      style: { width: 220, height: 110 },
      data: {
        type: 'flowchart-decision',
        text: decision,
        color: '2',
        diagramRole: 'meeting-decision',
      },
    });
    y += 130;
  }

  return nodes;
}

export function getMeetingEndDefaultTab(summary: MeetingSummary | null): 'diagram' | 'summary' {
  if (!summary) return 'diagram';
  return summary.decisions.length > 0 ||
    summary.nextActions.length > 0 ||
    summary.openIssues.length > 0
    ? 'summary'
    : 'diagram';
}

export function useMeetingEndDialogVM({
  onClose,
  onFitView,
}: UseMeetingEndDialogVMOptions): UseMeetingEndDialogVMResult {
  const title = useMeetingTitle();
  const summary = useMeetingSummary();
  const transcripts = useMeetingTranscripts();
  const structuringCount = useMeetingStore((state) => state.structuringCount);
  const creditsUsed = useMeetingStore((state) => state.creditsUsed);
  const elapsedSeconds = useMeetingStore((state) => state.elapsedSeconds);
  const resetMeeting = useMeetingStore((state) => state.resetMeeting);
  const sessionId = useMeetingStore((state) => state.sessionId);
  const nodes = useCanvasStore((state) => state.nodes);
  const { addNode, addEdge } = useCanvasActions();

  // 관계 추출 (#952)
  const [isExtracting, setIsExtracting] = useState(false);
  const [relationResult, setRelationResult] = useState<RelationExtractionResult | null>(null);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [summaryNodesCreated, setSummaryNodesCreated] = useState(false);

  const canCreateSummaryNodes =
    !!summary &&
    !summaryNodesCreated &&
    (summary.decisions.length > 0 || summary.nextActions.length > 0);

  const handleExtractRelations = useCallback(async () => {
    if (!sessionId) return;
    setIsExtracting(true);
    setExtractionError(null);
    try {
      const result = await meetingRelationApi.extractRelations(sessionId);
      setRelationResult(result);
    } catch (err) {
      setExtractionError(err instanceof Error ? err.message : 'Failed to extract relations');
    } finally {
      setIsExtracting(false);
    }
  }, [sessionId]);

  const handleAcceptRelations = useCallback(
    (
      suggestedNodes: RelationExtractionResult['suggestedNodes'],
      suggestedEdges: RelationExtractionResult['suggestedEdges'],
    ) => {
      const maxX = nodes.reduce(
        (max, n) => Math.max(max, (n.position?.x ?? 0) + (n.width ?? 200)),
        0,
      );
      const offsetX = maxX + 100;

      const idMap = new Map<string, string>();

      for (const sn of suggestedNodes) {
        const newId = generateId();
        idMap.set(sn.id, newId);
        addNode({
          id: newId,
          type: sn.type as CanvasNodeType,
          position: { x: sn.x + offsetX, y: sn.y },
          width: sn.width,
          height: sn.height,
          style: { width: sn.width, height: sn.height },
          data: { type: sn.type as CanvasNodeType, ...sn.data },
        });
      }

      for (const se of suggestedEdges) {
        const source = idMap.get(se.fromNode);
        const target = idMap.get(se.toNode);
        if (!source || !target) continue;
        addEdge({
          id: generateId(),
          source,
          target,
          sourceHandle: se.fromSide ?? 'right',
          targetHandle: se.toSide ?? 'left',
          data: { label: se.label },
        });
      }

      setRelationResult(null);
      onClose();
    },
    [nodes, addNode, addEdge, onClose],
  );

  const handleRejectRelations = useCallback(() => setRelationResult(null), []);
  const closeRelationsPanel = useCallback(() => setRelationResult(null), []);

  const handleCreateSummaryNodes = useCallback(() => {
    if (!summary || summaryNodesCreated) return;

    const maxX = nodes.reduce(
      (max, n) => Math.max(max, (n.position?.x ?? 0) + (n.width ?? 200)),
      0,
    );
    const summaryNodes = buildMeetingSummaryNodes(summary, {
      offsetX: maxX + 100,
      offsetY: 0,
    });

    for (const node of summaryNodes) {
      addNode({ id: generateId(), ...node });
    }
    setSummaryNodesCreated(true);
  }, [summary, summaryNodesCreated, nodes, addNode]);

  // 닫기 시 약간의 지연 후 미팅 상태 리셋 (#799/#811: setTimeout 누수 방지)
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    },
    [],
  );

  const handleClose = useCallback(() => {
    onClose();
    closeTimeoutRef.current = setTimeout(() => resetMeeting(), 300);
  }, [onClose, resetMeeting]);

  const handleFitView = useCallback(() => {
    onFitView?.();
    onClose();
  }, [onFitView, onClose]);

  return {
    title,
    summary,
    transcripts,
    structuringCount,
    creditsUsed,
    elapsedSeconds,
    canvasNodesCount: nodes.length,
    isExtracting,
    relationResult,
    extractionError,
    canCreateSummaryNodes,
    summaryNodesCreated,
    handleClose,
    handleFitView,
    handleCreateSummaryNodes,
    handleExtractRelations,
    handleAcceptRelations,
    handleRejectRelations,
    closeRelationsPanel,
  };
}
