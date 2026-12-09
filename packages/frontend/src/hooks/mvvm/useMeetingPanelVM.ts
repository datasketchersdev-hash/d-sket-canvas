/**
 * MeetingPanel ViewModel
 *
 * 우측 사이드바(또는 모바일 바텀 시트)로 트랜스크립트 + 미팅 상태를 보여주는 패널의 VM.
 */
import { useEffect, useMemo, useState } from 'react';

import {
  useMeetingStore,
  useMeetingStatus,
  useMeetingElapsedSeconds,
  useMeetingTitle,
  useIsMeetingPanelOpen,
  useMeetingStructuringCount,
  useMeetingTranscripts,
  useMeetingInterimText,
} from '@/store/meetingStore';
import { useConnectionError, useIsReconnecting } from '@/store/collaborationStore';
import { useCanvasNodes } from '@/store/canvasStore';
import type { CanvasNode } from '@/types';

export interface DecisionTreeStatus {
  currentAgenda: string | null;
  openIssueCount: number;
  decisionCount: number;
  actionCount: number;
}

function readMeetingNodeRole(node: Pick<CanvasNode, 'data'>): string | undefined {
  const role = node.data?.role ?? node.data?.diagramRole;
  return typeof role === 'string' ? role : undefined;
}

function readMeetingNodeLabel(node: Pick<CanvasNode, 'data'>): string | null {
  const label = node.data?.label ?? node.data?.text;
  return typeof label === 'string' && label.trim() ? label.trim() : null;
}

export function buildDecisionTreeStatus(nodes: Array<Pick<CanvasNode, 'data'>>): DecisionTreeStatus {
  let currentAgenda: string | null = null;
  let openIssueCount = 0;
  let decisionCount = 0;
  let actionCount = 0;

  for (const node of nodes) {
    const role = readMeetingNodeRole(node);
    if (role === 'agenda') {
      currentAgenda = readMeetingNodeLabel(node) ?? currentAgenda;
    } else if (role === 'issue') {
      const status = typeof node.data?.status === 'string' ? node.data.status : '';
      if (!['closed', 'resolved', 'done'].includes(status.toLowerCase())) {
        openIssueCount += 1;
      }
    } else if (role === 'decision') {
      decisionCount += 1;
    } else if (role === 'action') {
      actionCount += 1;
    }
  }

  return {
    currentAgenda,
    openIssueCount,
    decisionCount,
    actionCount,
  };
}

export interface UseMeetingPanelVMResult {
  // 표시 상태
  isPanelOpen: boolean;
  status: string;
  elapsedSeconds: number;
  title: string;
  structuringCount: number;
  transcriptCount: number;
  interimText: string;
  decisionTreeStatus: DecisionTreeStatus;
  // 연결 경고
  hasConnectionWarning: boolean;
  isReconnecting: boolean;
  // 인디케이터
  dotVisible: boolean;
  // 핸들러
  togglePanel: () => void;
}

export function useMeetingPanelVM(): UseMeetingPanelVMResult {
  const status = useMeetingStatus();
  const elapsedSeconds = useMeetingElapsedSeconds();
  const title = useMeetingTitle();
  const isPanelOpen = useIsMeetingPanelOpen();
  const togglePanel = useMeetingStore((state) => state.togglePanel);
  const structuringCount = useMeetingStructuringCount();
  const connectionError = useConnectionError();
  const isReconnecting = useIsReconnecting();
  const transcripts = useMeetingTranscripts();
  const interimText = useMeetingInterimText();
  const nodes = useCanvasNodes();
  const decisionTreeStatus = useMemo(() => buildDecisionTreeStatus(nodes), [nodes]);

  // 녹음 인디케이터 점멸
  const [dotVisible, setDotVisible] = useState(true);
  useEffect(() => {
    if (status !== 'active') {
      setDotVisible(true);
      return;
    }
    const id = setInterval(() => setDotVisible((v) => !v), 800);
    return () => clearInterval(id);
  }, [status]);

  return {
    isPanelOpen,
    status,
    elapsedSeconds,
    title,
    structuringCount,
    interimText,
    transcriptCount: transcripts.length,
    decisionTreeStatus,
    hasConnectionWarning: Boolean(connectionError) || isReconnecting,
    isReconnecting,
    dotVisible,
    togglePanel,
  };
}
