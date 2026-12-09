import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useReactFlow } from '@xyflow/react';
import { meetingHistoryApi } from '@/lib/api/meeting';
import { trackFunnelEvent } from '@/lib/analytics';
import { refreshCommittedCanvas } from '@/lib/canvasPersistence';
import { loggers } from '@/lib/logger';
import { meetingAgendaMobilePadding } from '@/lib/meetingAgendaLayout';
import type { CanvasNode } from '@/types';

const agendaStatuses = new Set(['active', 'paused']);
const settleAfterEndMs = 40_000;

export function useMeetingAgendaVM(
  canvasId: string | undefined, meetingSessionId: string | null, localMeetingActive: boolean, enabled: boolean,
  nodes: readonly CanvasNode[],
  mobileViewport?: RefObject<HTMLDivElement>,
) {
  const [dismissedSession, setDismissedSession] = useState<string | null>(null);
  const wasActive = useRef(false);
  const settleUntil = useRef(0);
  const focusedSession = useRef<string | null>(null);
  const hostedSession = useRef<string | null>(null);
  const { fitView } = useReactFlow();
  useEffect(() => {
    if (wasActive.current && !localMeetingActive) settleUntil.current = Date.now() + settleAfterEndMs;
    wasActive.current = localMeetingActive;
  }, [localMeetingActive]);

  const history = useQuery({
    queryKey: ['agenda-meetings', canvasId, meetingSessionId, localMeetingActive],
    queryFn: enabled && canvasId ? () => meetingHistoryApi.getHistory(canvasId) : skipToken,
    staleTime: 10_000,
    refetchInterval: query => enabled && !localMeetingActive && query.state.data?.some(
      item => item.agendaMode && agendaStatuses.has(item.sessionStatus ?? ''),
    ) ? 5000 : false,
  });
  const meetings = history.data ?? [];
  const meeting = meetingSessionId ? meetings.find(item => item.sessionId === meetingSessionId) : meetings[0];
  const sessionId = meetingSessionId ?? meeting?.sessionId ?? '';
  const live = localMeetingActive || (!!meeting?.agendaMode && agendaStatuses.has(meeting.sessionStatus ?? ''));
  const endedAt = meeting?.endedAt ? Date.parse(meeting.endedAt) : 0;
  const agendaNodes = sessionId ? nodes.filter(node => node.id.startsWith(`meeting-agenda:${sessionId}:`)) : [];
  const firstAgendaNode = agendaNodes[0]?.id;
  const getFitPadding = useCallback(() => {
    const canvas = mobileViewport?.current;
    if (!canvas) return 0.18;
    const toolbar = canvas.querySelector('[data-canvas-mobile-toolbar]');
    const sheet = document.querySelector('[data-mobile-meeting-sheet]');
    return meetingAgendaMobilePadding(
      canvas.getBoundingClientRect(), toolbar?.getBoundingClientRect(), sheet?.getBoundingClientRect(),
    );
  }, [mobileViewport]);

  function focusAgenda() {
    if (!agendaNodes.length) return;
    void fitView({
      nodes: agendaNodes.map(({ id }) => ({ id })), padding: getFitPadding(), maxZoom: 1, duration: 300,
    });
  }

  useEffect(() => {
    if (!enabled || !localMeetingActive || !sessionId || !firstAgendaNode || focusedSession.current === sessionId) return;
    focusedSession.current = sessionId;
    // Follow the first generated card without changing the viewport on each update.
    void fitView({ nodes: [{ id: firstAgendaNode }], padding: getFitPadding(), maxZoom: 1, duration: 300 });
  }, [enabled, localMeetingActive, sessionId, firstAgendaNode, fitView, getFitPadding]);

  const agenda = useQuery({
    queryKey: ['meeting-agenda', sessionId],
    queryFn: () => meetingHistoryApi.getAgendaDiagram(sessionId),
    enabled: enabled && Boolean(sessionId),
    refetchInterval: () => (
      dismissedSession !== sessionId && (live || Math.max(settleUntil.current, endedAt + settleAfterEndMs) > Date.now())
    ) ? 1500 : false,
  });
  const canvasVersion = agenda.data?.canvasVersion;
  const hasCommittedAgenda = canvasVersion !== undefined && Boolean(agenda.data?.topics.length);
  useEffect(() => {
    if (!enabled || !sessionId) return;
    if (localMeetingActive) hostedSession.current = sessionId;
    if (hasCommittedAgenda && hostedSession.current === sessionId) trackFunnelEvent('first_diagram_generated');
  }, [enabled, localMeetingActive, sessionId, hasCommittedAgenda]);
  // The committed websocket event is the fast path. Polling repairs a missed event.
  useEffect(() => {
    if (!enabled || !canvasId || canvasVersion === undefined) return;
    void refreshCommittedCanvas(canvasId, canvasVersion).catch(error => {
      loggers.meeting.warn('[Meeting] agenda canvas refresh failed:', error);
    });
  }, [enabled, canvasId, canvasVersion, agenda.dataUpdatedAt]);

  const visible = enabled && !live && Boolean(agenda.data) && canvasVersion === undefined && dismissedSession !== sessionId;
  const transcript = useQuery({
    queryKey: ['meeting-agenda-transcript', sessionId, agenda.data?.revision ?? agenda.data?.generatedAt],
    queryFn: () => meetingHistoryApi.getTranscripts(sessionId),
    enabled: visible,
    placeholderData: previous => previous?.[0]?.sessionId === sessionId ? previous : undefined,
  });

  return {
    sessionId, live, visible, canvasNodeCount: agendaNodes.length,
    focusAgenda,
    committedRevision: canvasVersion === undefined ? undefined : agenda.data?.revision,
    dismiss: () => setDismissedSession(sessionId),
    loadError: agenda.isError || transcript.isError,
    view: agenda.data, source: transcript.data,
  };
}
