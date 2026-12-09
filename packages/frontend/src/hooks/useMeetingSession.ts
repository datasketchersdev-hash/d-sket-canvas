/**
 * useMeetingSession — Meeting 세션 시작/종료, STT, WebSocket 이벤트 처리
 *
 * Editor.tsx에서 추출 (#67). Meeting 관련 로직을 캡슐화:
 * - REST API로 세션 생성/종료
 * - STT provider 초기화 (canvas-stt-ws → Whisper → WebSpeech 폴백)
 * - meeting:structured / meeting:summary WS 이벤트
 * - 전사본 WS/REST 전송
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import i18next from 'i18next';
import { useShallow } from 'zustand/react/shallow';
import type { Socket } from 'socket.io-client';
import { useMeetingStore, useIsMeetingActive } from '@/store/meetingStore';
import type { MeetingSummary } from '@/store/meetingStore';
import { useCanvasStore } from '@/store/canvasStore';
import { getBestProviderType, resetProvider } from '@/lib/stt';
import type { STTProvider, STTProviderType } from '@/lib/stt';
import {
  createBestSttProvider,
  needsSessionId,
  nextSttProviderKind,
} from '@/lib/stt/provider-lifecycle';
import { configureSessionedProviderEmit, emitMeetingWithAck } from '@/lib/stt/sessioned-provider-emit';
import { MeetingAudioLimitError, MeetingAudioQueueBusyError } from '@/lib/stt/meeting-audio-recorder';
import { useSttConfig } from '@/hooks/useSttConfig';
import type { UseWebSocketReturn } from '@/hooks/useWebSocket';
import { useTranscriptDedup, type PendingTranscript as DedupPendingTranscript } from '@/hooks/transcript/useTranscriptDedup';
import { createTranscriptEmitter } from '@/hooks/transcript/transcript-emitter';
import { meetingApi } from '@/lib/api/ai';
import { trackFunnelEvent } from '@/lib/analytics';
import { meetingHistoryApi, meetingTemplateApi, type MeetingStructuringResult } from '@/lib/api/meeting';
import { refreshCommittedCanvas } from '@/lib/canvasPersistence';
import type { CanvasNode } from '@/types';
import { loggers } from '@/lib/logger';
import { toast } from '@/store/toastStore';
import { ServerEvents } from '@/lib/constants/server-events';

interface MeetingStructuredEvent {
  sessionId?: string;
  eventId?: string;
  runIndex?: number;
  canvasVersion?: number;
  result?: MeetingStructuringResult;
  creditsUsed?: number;
}

interface MeetingConfig {
  title: string;
  language: string;
  transcriptEnabled: boolean;
  summaryEnabled: boolean;
  mindmapMode?: boolean;
  agendaMode?: boolean;
  focusMode?: boolean;
  templateId?: string;
}

const log = loggers.meeting;

export type MeetingSttConnectionState = 'connected' | 'connecting' | 'disconnected' | 'reconnecting';

interface MeetingSummaryPollOptions {
  attempts?: number;
  intervalMs?: number;
}

// PendingTranscript는 hooks/transcript/useTranscriptDedup에서 import (DedupPendingTranscript 별칭)
type PendingTranscript = DedupPendingTranscript;

export async function waitForMeetingSummary(
  sessionId: string,
  fetchSession: (sessionId: string) => Promise<{ summary?: MeetingSummary | null }>,
  options: MeetingSummaryPollOptions = {},
): Promise<MeetingSummary | null> {
  const attempts = options.attempts ?? 10;
  const intervalMs = options.intervalMs ?? 3000;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const session = await fetchSession(sessionId);
    if (session.summary) {
      return session.summary;
    }
    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  return null;
}

interface UseMeetingSessionOptions {
  canvasId: string | undefined;
  wsSocket: Socket | null;
  /** useWebSocket의 typed emit. 호출처에서 좁은 시그니처를 그대로 전달 가능 (캐스트 불필요) */
  emitWs: UseWebSocketReturn['emit'];
  addNode: (data: Omit<CanvasNode, 'id'> & { id?: string }) => string | void;
  setCenter?: (x: number, y: number, options?: { duration?: number; zoom?: number }) => void;
}

export function useMeetingSession({
  canvasId,
  wsSocket,
  emitWs,
  addNode,
  setCenter,
}: UseMeetingSessionOptions) {
  const {
    startMeeting,
    endMeeting: endMeetingAction,
    setInterimText,
    setAudioStatusText,
    addTranscript,
    mergeSavedTranscripts,
    setSummary,
    incrementStructuring,
    addCreditsUsed,
    setSessionId,
  } = useMeetingStore(useShallow((state) => ({
    startMeeting: state.startMeeting,
    endMeeting: state.endMeeting,
    setInterimText: state.setInterimText,
    setAudioStatusText: state.setAudioStatusText,
    addTranscript: state.addTranscript,
    mergeSavedTranscripts: state.mergeSavedTranscripts,
    setSummary: state.setSummary,
    incrementStructuring: state.incrementStructuring,
    addCreditsUsed: state.addCreditsUsed,
    setSessionId: state.setSessionId,
  })));
  const anyMeetingActive = useIsMeetingActive();
  const meetingCanvasId = useMeetingStore((state) => state.sessionCanvasId);
  const sessionId = useMeetingStore((state) => state.sessionCanvasId === canvasId ? state.sessionId : null);
  const belongsToCanvas = Boolean(canvasId && meetingCanvasId === canvasId);
  const isMeetingActive = anyMeetingActive && belongsToCanvas;
  const agendaMode = useMeetingStore((state) => state.agendaMode);
  const { data: sttConfig } = useSttConfig();

  const [isMeetingEndDialogOpen, setIsMeetingEndDialogOpen] = useState(false);
  const [meetingNodesCreated, setMeetingNodesCreated] = useState(0);
  const [sttConnectionState, setSttConnectionState] = useState<MeetingSttConnectionState>('disconnected');
  const [isSttConnecting, setIsSttConnecting] = useState(false);
  // #1099: Track structuring in-progress state for UI loading indicator
  const [isStructuring, setIsStructuring] = useState(false);
  const receivedRunsRef = useRef(new Set<string>());
  const sttProviderRef = useRef<STTProvider | null>(null);
  const [recordingSpeaker, setRecordingSpeaker] = useState('');
  const recordingSpeakerRef = useRef('');
  const chooseRecordingSpeaker = useCallback((value: string) => {
    const name = value.trim().slice(0, 80);
    recordingSpeakerRef.current = name;
    sttProviderRef.current?.setRecordingSpeaker?.(name);
    setRecordingSpeaker(name);
  }, []);
  const mindmapModeRef = useRef(false);
  const emitWsRef = useRef<UseWebSocketReturn['emit'] | null>(null);
  const wsSocketRef = useRef(wsSocket);
  const endingSessionRef = useRef<string | null>(null);
  const limitedAudioSessionRef = useRef<string | null>(null);
  const waitForTranscriptDeliveryRef = useRef<(() => Promise<void>) | null>(null);
  // #105: Active template ID — set when meeting started from a saved template
  const activeTemplateIdRef = useRef<string | null>(null);
  // #185: 중복 시작 방지 — 빠른 연속 클릭 시 REST 중복 호출 차단
  const isStartingRef = useRef(false);
  const pendingTranscriptsRef = useRef<PendingTranscript[]>([]);
  // #1046: 구조화 이벤트 영속화 — 미팅 시작 시각 (offsetMs 계산용)
  const meetingStartedAtRef = useRef<number | null>(null);
  // Transcript 중복 차단 + ms 정규화 (#1314, EPIC #1312 B-1)
  const { normalizeMeetingMs, addTranscriptDeduped, clearDedupHistory } =
    useTranscriptDedup(addTranscript, meetingStartedAtRef);
  const focusModeRef = useRef(false);
  const focusTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const meetingStatus = useMeetingStore((state) => state.status);
  const roomSessionId = useMeetingStore((state) => (
    state.sessionCanvasId === canvasId && (state.status === 'active' || state.status === 'paused')
      ? state.sessionId
      : null
  ));

  const setSttState = useCallback((next: MeetingSttConnectionState) => {
    setSttConnectionState(next);
  }, []);

  // Sync emitWs ref
  emitWsRef.current = emitWs;
  wsSocketRef.current = wsSocket;

  const focusNodeCenter = useCallback(
    (nodeId: string) => {
      if (!setCenter) return;
      const node = useCanvasStore.getState().nodes.find((n) => n.id === nodeId);
      if (!node) return;
      setCenter(
        node.position.x + (node.width ?? 200) / 2,
        node.position.y + (node.height ?? 80) / 2,
        { duration: 420, zoom: 1 },
      );
    },
    [setCenter],
  );

  const isCurrentMeeting = useCallback((sessionId?: string | null) => {
    const meeting = useMeetingStore.getState();
    return Boolean(canvasId && canvasId === useCanvasStore.getState().canvasId &&
      sessionId && meeting.sessionCanvasId === canvasId && meeting.sessionId === sessionId);
  }, [canvasId]);

  const toSavedTranscript = useCallback((transcript: PendingTranscript & { id: string }) => {
    const startMs = normalizeMeetingMs(transcript.startMs);
    return {
      id: transcript.id,
      text: transcript.text,
      startMs,
      endMs: Math.max(startMs, normalizeMeetingMs(transcript.endMs)),
      isFinal: true,
      speakerId: transcript.speakerId ?? undefined,
      speakerName: transcript.speakerName ?? undefined,
      speakerColor: transcript.speakerColor ?? undefined,
    };
  }, [normalizeMeetingMs]);

  const recordStructuringRun = useCallback((event: MeetingStructuredEvent) => {
    if (!isCurrentMeeting(event.sessionId) || !event.result) return;
    const runIndex = event.runIndex ?? event.result.runIndex;
    const key = runIndex !== undefined ? `run:${runIndex}` : event.eventId;
    if (!key) return;
    const runKey = `${event.sessionId}:${key}`;
    if (receivedRunsRef.current.has(runKey)) return;
    receivedRunsRef.current.add(runKey);

    const addedNodeIds = new Set(event.result.additions?.filter((item) => item.type === 'node').map((item) => item.id));
    incrementStructuring();
    if (event.creditsUsed) addCreditsUsed(event.creditsUsed);
    setMeetingNodesCreated((count) => count + addedNodeIds.size);
    return addedNodeIds;
  }, [addCreditsUsed, incrementStructuring, isCurrentMeeting]);

  const stopMeetingStreaming = useCallback(() => {
    setIsSttConnecting(false);
    sttProviderRef.current?.stop();
    setSttState('disconnected');
    setInterimText('');
    for (const timeoutId of focusTimeoutsRef.current) {
      clearTimeout(timeoutId);
    }
    focusTimeoutsRef.current = [];
    pendingTranscriptsRef.current = [];
    clearDedupHistory();
    focusModeRef.current = false;
  }, [clearDedupHistory, setInterimText, setSttState]);

  // Initialize STT provider (default: backend-ws-stream → canvas-stt-ws → whisper → webspeech)
  // Deferred until sttConfig is available; canvas-stt-ws requires wsUrl from config.
  if (!sttProviderRef.current && sttConfig) {
    sttProviderRef.current = createBestSttProvider(sttConfig);
  }

  // ── handleMeetingStart ──────────────────────────────────────────────────
  const handleMeetingStart = useCallback(
    async (config: MeetingConfig) => {
      // #185: 중복 클릭 방지
      if (isStartingRef.current) return;
      if (!canvasId) {
        log.warn('[Meeting] Cannot start meeting without canvasId');
        throw new Error('MEETING_CANVAS_MISSING');
      }
      const ongoing = useMeetingStore.getState();
      if (ongoing.status === 'active' || ongoing.status === 'paused') {
        throw new Error(ongoing.sessionCanvasId === canvasId ? 'MEETING_ALREADY_ACTIVE' : 'MEETING_ACTIVE_ON_ANOTHER_CANVAS');
      }
      if (!sttConfig) {
        log.warn('[Meeting] Cannot start meeting: STT config not yet loaded');
        throw new Error('MEETING_STT_CONFIG_MISSING');
      }
      isStartingRef.current = true;
      limitedAudioSessionRef.current = null;
      recordingSpeakerRef.current = '';
      setRecordingSpeaker('');
      receivedRunsRef.current.clear();
      setMeetingNodesCreated(0);
      setIsStructuring(false);

      // #20: Store mindmap mode for transcript WS events
      mindmapModeRef.current = config.mindmapMode ?? false;
      focusModeRef.current = config.focusMode ?? false;
      meetingStartedAtRef.current = Date.now();
      // #105: Track active template
      activeTemplateIdRef.current = config.templateId ?? null;

      // #34/#197: Provider is automatic: backend-ws-stream → canvas-stt-ws → Whisper → WebSpeech.
      // #698: Stop previous provider before replacing to prevent mic stream leak
      let activeSttKind: STTProviderType;
      setSttState(config.transcriptEnabled ? 'connecting' : 'disconnected');

      // ── Shared STT callback binder — reused when falling back to another provider ──
      // Declared before REST call so STT can start in parallel for providers
      // that don't need sessionId (CanvasSTTWebSocket, WebSpeech).
      let serverSessionId: string | null = null;
      let sttProviderStarted = false;
      let startAttemptFailed = false;
      let recordingError: string | null = null;
      let audioLimitReached = false;

      // Transcript 송신/큐잉/flush — factory로 추출 (#1314 B-3 step 2)
      const transcriptEmitter = createTranscriptEmitter({
        emitWsRef,
        mindmapModeRef,
        pendingTranscriptsRef,
        sendWithAck: (payload) => emitMeetingWithAck(wsSocketRef.current, 'meeting:transcript', payload),
      });
      waitForTranscriptDeliveryRef.current = transcriptEmitter.waitForDelivery;
      const sendTranscript = transcriptEmitter.send;
      const queueTranscript = transcriptEmitter.queue;
      const flushPendingTranscripts = transcriptEmitter.flush;

      const bindProvider = (provider: STTProvider) => {
        const isCurrentProvider = () => !startAttemptFailed && sttProviderRef.current === provider;
        provider.onConnected = () => {
          if (!isCurrentProvider() || audioLimitReached) return;
          if (recordingError && serverSessionId) setAudioStatusText('');
          recordingError = null;
          setIsSttConnecting(false);
          setSttState('connected');
        };

        provider.onResult = (result) => {
          if (!isCurrentProvider() || audioLimitReached) return;
          setSttState('connected');
          if (!result.isFinal) {
            if (serverSessionId) setInterimText(result.text);
            return;
          }

          const startMs = normalizeMeetingMs(result.startMs);
          const endMs = Math.max(startMs, normalizeMeetingMs(result.endMs));
          const transcriptPayload = {
            text: result.text,
            ...(result.speakerId ? { speakerId: result.speakerId } : {}),
            ...(result.speakerName ? { speakerName: result.speakerName } : {}),
            startMs,
            endMs,
            confidence: result.confidence,
          };
          if (!serverSessionId) {
            queueTranscript(transcriptPayload);
            return;
          }

          setInterimText('');
          addTranscriptDeduped(transcriptPayload);
          sendTranscript(serverSessionId, transcriptPayload);
        };

        provider.onEnd = () => {
          if (isCurrentProvider() && serverSessionId) setInterimText('');
        };

        // #197: Cascading fallback: backend-meeting-audio-stream → canvas-stt-ws → whisper → webspeech
        provider.onError = (err) => {
          if (!isCurrentProvider() || audioLimitReached) return;
          if (err instanceof MeetingAudioLimitError) {
            audioLimitReached = true;
            limitedAudioSessionRef.current = serverSessionId;
            setIsSttConnecting(false);
            setSttState('disconnected');
            setInterimText('');
            recordingError = i18next.t(err.reason === 'beta_minutes_exhausted'
              ? 'meeting:startDialog.betaMinutesExhausted'
              : 'meeting:startDialog.betaMeetingLimit');
            if (serverSessionId && !endingSessionRef.current) setAudioStatusText(recordingError);
            return;
          }
          if (endingSessionRef.current) return;
          if (err instanceof MeetingAudioQueueBusyError) {
            setSttState('reconnecting');
            if (serverSessionId) setAudioStatusText(i18next.t('meeting:startDialog.microphoneQueueBusy'));
            return;
          }
          setIsSttConnecting(false);
          sttProviderStarted = false;
          const nextKind = nextSttProviderKind(activeSttKind, err.message, sttConfig);
          if (!nextKind) {
            setSttState('disconnected');
            const permissionDenied = err.name === 'NotAllowedError' || err.name === 'SecurityError';
            recordingError = i18next.t(permissionDenied
              ? 'meeting:startDialog.microphonePermission'
              : 'meeting:startDialog.microphoneFailure');
            if (serverSessionId) setAudioStatusText(recordingError);
            console.error(`[Meeting STT] ${activeSttKind} gave up: ${err.message}`);
            log.error('[Meeting STT] error:', err);
            return;
          }

          console.warn(`[Meeting STT] ${activeSttKind} unavailable (${err.message}) — falling back to ${nextKind}`);
          log.warn(`[Meeting STT] ${activeSttKind} unavailable (${err.message}) — falling back to ${nextKind}`);
          setSttState('reconnecting');
          sttProviderRef.current?.stop(); // #698: clean up before replacing

          activeSttKind = nextKind;
          const nextProvider = resetProvider(activeSttKind, sttConfig);
          sttProviderRef.current = nextProvider;
          sttProviderStarted = false;
          bindAndStartSTT(
            nextProvider,
            activeSttKind,
            serverSessionId,
          );
        };
      };

      const configureSessionedProvider = (provider: STTProvider, sid: string | null) => {
        configureSessionedProviderEmit({ provider, sid, emitWsRef, socketRef: wsSocketRef });
      };

      const startProviderIfReady = (provider: STTProvider, kind: STTProviderType, sid?: string | null) => {
        if (audioLimitReached || !config.transcriptEnabled || sttProviderStarted || (needsSessionId(kind) && !sid)) return;
        if (!provider.isSupported) {
          provider.onError?.(new Error(provider.unsupportedReason ?? 'STT provider is unavailable'));
          return;
        }
        sttProviderStarted = true;
        setIsSttConnecting(true);
        const reportError = (error: unknown) => {
          const isBrowserError = typeof DOMException !== 'undefined' && error instanceof DOMException;
          provider.onError?.(error instanceof Error || isBrowserError ? error : new Error(String(error)));
        };
        try {
          if (needsSessionId(kind)) configureSessionedProvider(provider, sid ?? null);
          provider.setRecordingSpeaker?.(recordingSpeakerRef.current);
          void Promise.resolve(provider.start(config.language)).catch(reportError);
        } catch (error) {
          reportError(error);
        }
      };

      const bindAndStartSTT = (provider: STTProvider, kind: STTProviderType, sid?: string | null) => {
        bindProvider(provider);
        startProviderIfReady(provider, kind, sid);
        if (!needsSessionId(kind)) {
          log.info(`[Meeting] STT started in parallel (${kind})`);
        } else {
          log.info(`[Meeting] STT waiting for sessionId before start (${kind})`);
        }
      };

      try {
        activeSttKind = getBestProviderType(sttConfig);
        log.info(
          `[Meeting STT] using provider for session start: kind=${activeSttKind} ` +
          `serverProvider=${sttConfig.provider} chunkSeconds=${sttConfig.chunkSeconds}`,
        );
        const previousProvider = sttProviderRef.current;
        sttProviderRef.current = null;
        previousProvider?.stop();
        const stt = resetProvider(activeSttKind, sttConfig);
        sttProviderRef.current = stt;
        bindAndStartSTT(stt, activeSttKind);

        const session = await meetingApi.start({
          canvasId,
          title: config.title,
          language: config.language,
          options: {
            transcriptEnabled: config.transcriptEnabled,
            summaryEnabled: config.summaryEnabled,
            mindmapMode: config.mindmapMode ?? false,
            ...(config.agendaMode ? { agendaMode: true } : {}),
          },
        });
        if (!session?.id) throw new Error('MEETING_START_RESPONSE_INVALID');
        serverSessionId = session.id;
        if (audioLimitReached) limitedAudioSessionRef.current = session.id;
        startMeeting(config.title, config.language, {
          transcriptEnabled: config.transcriptEnabled,
          summaryEnabled: config.summaryEnabled,
          ...(config.agendaMode ? { agendaMode: true } : {}),
          canvasId,
          creditsUsed: session.creditsUsed ?? 0,
        });
        setSessionId(session.id, canvasId);
        trackFunnelEvent('first_meeting_started');
        if (recordingError) setAudioStatusText(recordingError);
        useMeetingStore.getState().setPanelOpen(true);
        for (const pending of pendingTranscriptsRef.current) addTranscriptDeduped(pending);
        flushPendingTranscripts(session.id);
        log.info(
          `stage=started sessionId=${session.id} canvasId=${canvasId} ` +
          `sttProvider=${sttProviderRef.current?.constructor.name ?? activeSttKind} mindmapMode=${config.mindmapMode ?? false}`,
        );

        // Sessioned providers wait until the server confirms the meeting.
        if (needsSessionId(activeSttKind) && sttProviderRef.current) {
          startProviderIfReady(sttProviderRef.current, activeSttKind, serverSessionId);
          log.info('[Meeting] STT started after REST (sessionId required)');
        }

        // #105: If started from a template, load carryover nodes and add to canvas
        if (config.templateId) {
          try {
            const { carryoverNodes } = await meetingTemplateApi.buildStartingState(config.templateId);
            if (!isCurrentMeeting(session.id)) return;
            for (const nodeData of carryoverNodes) {
              addNode(nodeData as Omit<CanvasNode, 'id'> & { id?: string });
            }
            if (carryoverNodes.length > 0) {
              log.info(`[Meeting] ${carryoverNodes.length} carryover node(s) added from template`);
            }
          } catch (err) {
            log.warn('[Meeting] Failed to load template carryover nodes:', err);
          }
        }
      } catch (err) {
        startAttemptFailed = true;
        log.error('[Meeting] start failed:', err);
        stopMeetingStreaming();
        throw err;
      } finally {
        isStartingRef.current = false;
      }
    },
    [
      startMeeting,
      setInterimText,
      addTranscriptDeduped,
      normalizeMeetingMs,
      setAudioStatusText,
      setSessionId,
      setSttState,
      stopMeetingStreaming,
      canvasId,
      addNode,
      sttConfig,
      isCurrentMeeting,
    ]
  );

  // ── STT stop on meeting end ─────────────────────────────────────────────
  useEffect(() => {
    if (meetingStatus === 'ended' || meetingStatus === 'idle') {
      stopMeetingStreaming();
    }
  }, [meetingStatus, stopMeetingStreaming]);

  // ── Cleanup on unmount ──────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      sttProviderRef.current?.stop();
      // #1089: ref 정리 — GC 방해 방지 (STT provider, WS emitter, template ID)
      sttProviderRef.current = null;
      emitWsRef.current = null;
      wsSocketRef.current = null;
      setAudioStatusText('');
      pendingTranscriptsRef.current = [];
      clearDedupHistory();
      activeTemplateIdRef.current = null;
      meetingStartedAtRef.current = null;
      for (const timeoutId of focusTimeoutsRef.current) {
        clearTimeout(timeoutId);
      }
      focusTimeoutsRef.current = [];
      focusModeRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── WS events: meeting:structured + meeting:summary ─────────────────────
  useEffect(() => {
    if (!wsSocket) return;

    const handleMeetingStructured = (data: MeetingStructuredEvent) => {
      if (!canvasId || !isCurrentMeeting(data.sessionId)) return;
      setIsStructuring(false);
      const addedNodeIds = recordStructuringRun(data);
      if (!addedNodeIds) return;

      // The server already committed these changes. A missed canvas event is
      // repaired through the same versioned merge as normal collaboration.
      const refresh = data.canvasVersion === undefined
        ? Promise.resolve()
        : refreshCommittedCanvas(canvasId, data.canvasVersion);
      void refresh.catch((err) => log.warn('[Meeting] canvas refresh failed:', err)).then(() => {
        if (!focusModeRef.current || !isCurrentMeeting(data.sessionId)) return;
        Array.from(addedNodeIds).forEach((nodeId, index) => {
          const timeoutId = setTimeout(() => {
            focusTimeoutsRef.current = focusTimeoutsRef.current.filter((id) => id !== timeoutId);
            if (focusModeRef.current && isCurrentMeeting(data.sessionId)) focusNodeCenter(nodeId);
          }, index * 220);
          focusTimeoutsRef.current.push(timeoutId);
        });
      });
    };

    const handleMeetingTranscript = (data: {
      sessionId?: string;
      transcript?: PendingTranscript & { id?: string; sessionId?: string };
    }) => {
      const transcript = data.transcript;
      const sid = data.sessionId ?? transcript?.sessionId;
      if (!transcript?.text || !sid || !isCurrentMeeting(sid)) return;
      if (transcript.id) {
        mergeSavedTranscripts(sid, [toSavedTranscript({ ...transcript, id: transcript.id })]);
      } else {
        addTranscriptDeduped(transcript);
      }
    };

    const handleAudioStatus = (statusText: string, nextState: MeetingSttConnectionState) =>
      (data: { sessionId?: string; reason?: string }) => {
        if (!isCurrentMeeting(data.sessionId) || data.sessionId === limitedAudioSessionRef.current) return;
        setSttState(nextState);
        setAudioStatusText(data.reason ? `${statusText}: ${data.reason}` : statusText);
      };

    const handleAudioReceived = handleAudioStatus('오디오 수신됨', 'connected');
    const handleSttQueued = handleAudioStatus('음성 분석 대기 중', 'connecting');
    const handleSttProcessing = handleAudioStatus('음성 분석 중', 'connected');
    const handleSttEmpty = handleAudioStatus('감지된 발화 없음', 'connected');
    const handleSttFailed = handleAudioStatus('음성 분석 실패', 'disconnected');
    const handleTranscriptFinal = handleAudioStatus('전사 완료', 'connected');

    const handleMeetingSummary = (data: { sessionId?: string; summary: MeetingSummary }) => {
      if (!isCurrentMeeting(data.sessionId)) {
        log.warn('[Meeting] ignored summary event for inactive session', {
          currentSessionId: useMeetingStore.getState().sessionId,
          eventSessionId: data.sessionId,
        });
        return;
      }
      log.info('[Meeting] summary event received', data);
      stopMeetingStreaming();
      setSttState('disconnected');
      setSummary(data.summary);
      endMeetingAction();
      setIsMeetingEndDialogOpen(true);
    };

    // #1099: Structuring status event handlers
    const handleStructuringStarted = (data: { sessionId: string; runIndex: number }) => {
      if (!isCurrentMeeting(data.sessionId)) return;
      log.info(`[Meeting] structuring started (run ${data.runIndex})`);
      setIsStructuring(true);
    };

    const handleStructuringSkipped = (data: { sessionId: string; reason: string }) => {
      if (!isCurrentMeeting(data.sessionId)) return;
      log.debug(`[Meeting] structuring skipped: ${data.reason}`);
      setIsStructuring(false);
    };

    const handleStructuringFailed = (data: { sessionId: string; error: string }) => {
      if (!isCurrentMeeting(data.sessionId)) return;
      log.error(`[Meeting] structuring failed: ${data.error}`);
      setIsStructuring(false);
      toast.error('AI 구조화가 일시 실패했습니다');
    };

    wsSocket.on('meeting:structured', handleMeetingStructured as (...args: unknown[]) => void);
    wsSocket.on('meeting:transcript', handleMeetingTranscript as (...args: unknown[]) => void);
    wsSocket.on('meeting:summary', handleMeetingSummary as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_AUDIO_RECEIVED, handleAudioReceived as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STT_QUEUED, handleSttQueued as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STT_PROCESSING, handleSttProcessing as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STT_EMPTY, handleSttEmpty as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STT_FAILED, handleSttFailed as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_TRANSCRIPT_FINAL, handleTranscriptFinal as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STRUCTURING_STARTED, handleStructuringStarted as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STRUCTURING_SKIPPED, handleStructuringSkipped as (...args: unknown[]) => void);
    wsSocket.on(ServerEvents.MEETING_STRUCTURING_FAILED, handleStructuringFailed as (...args: unknown[]) => void);

    return () => {
      wsSocket.off('meeting:structured', handleMeetingStructured as (...args: unknown[]) => void);
      wsSocket.off('meeting:transcript', handleMeetingTranscript as (...args: unknown[]) => void);
      wsSocket.off('meeting:summary', handleMeetingSummary as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_AUDIO_RECEIVED, handleAudioReceived as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STT_QUEUED, handleSttQueued as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STT_PROCESSING, handleSttProcessing as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STT_EMPTY, handleSttEmpty as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STT_FAILED, handleSttFailed as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_TRANSCRIPT_FINAL, handleTranscriptFinal as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STRUCTURING_STARTED, handleStructuringStarted as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STRUCTURING_SKIPPED, handleStructuringSkipped as (...args: unknown[]) => void);
      wsSocket.off(ServerEvents.MEETING_STRUCTURING_FAILED, handleStructuringFailed as (...args: unknown[]) => void);
    };
  }, [
    wsSocket, addTranscriptDeduped, setSummary, setAudioStatusText, setSttState, endMeetingAction, canvasId,
    focusNodeCenter, isCurrentMeeting, mergeSavedTranscripts, recordStructuringRun, stopMeetingStreaming, toSavedTranscript,
  ]);

  useEffect(() => {
    if (!wsSocket || !canvasId || !roomSessionId) return;
    let joinAttempt = 0;
    const invalidateJoin = () => { joinAttempt += 1; };

    const joinMeetingRoom = () => {
      if (!wsSocket.connected || !isCurrentMeeting(roomSessionId)) return;
      const attempt = ++joinAttempt;
      const isFresh = () => attempt === joinAttempt && isCurrentMeeting(roomSessionId);
      wsSocket.timeout(8_000).emit('meeting:join', { sessionId: roomSessionId }, (
        error: Error | null,
        ack?: { success?: boolean; error?: string },
      ) => {
        if (!isFresh()) return;
        if (error || !ack?.success) {
          log.warn('[Meeting] room join failed:', error?.message ?? ack?.error);
          return;
        }
        void meetingHistoryApi.getTranscripts(roomSessionId).then((transcripts) => {
          if (!isFresh()) return;
          mergeSavedTranscripts(roomSessionId, transcripts
            .filter((transcript) => transcript.sessionId === roomSessionId)
            .map(toSavedTranscript));
        }).catch((err) => log.warn('[Meeting] transcript recovery failed:', err));

        void meetingHistoryApi.getStructuringRuns(roomSessionId).then((runs) => {
          if (!isFresh()) return;
          let latestCanvasVersion = 0;
          for (const run of runs) {
            if (run.sessionId !== roomSessionId || !run.result) continue;
            recordStructuringRun({ sessionId: run.sessionId, eventId: run.id, runIndex: run.runIndex, result: run.result });
            if (typeof run.canvasVersion === 'number' && Number.isFinite(run.canvasVersion)) {
              latestCanvasVersion = Math.max(latestCanvasVersion, run.canvasVersion);
            }
          }
          if (latestCanvasVersion > 0) return refreshCommittedCanvas(canvasId, latestCanvasVersion);
        }).catch((err) => log.warn('[Meeting] structuring status recovery failed:', err));
      });
    };

    wsSocket.on('connect', joinMeetingRoom);
    wsSocket.on('disconnect', invalidateJoin);
    joinMeetingRoom();

    return () => {
      invalidateJoin();
      wsSocket.off('connect', joinMeetingRoom);
      wsSocket.off('disconnect', invalidateJoin);
    };
  }, [wsSocket, canvasId, roomSessionId, isCurrentMeeting, mergeSavedTranscripts, recordStructuringRun, toSavedTranscript]);

  // ── Meeting controls handlers ───────────────────────────────────────────
  const handleMeetingPause = useCallback(async () => {
    const { sessionId: sid } = useMeetingStore.getState();
    if (sid && !endingSessionRef.current && isCurrentMeeting(sid)) {
      sttProviderRef.current?.pause();
      log.info(`stage=paused sessionId=${sid}`);
      try { await meetingApi.pause(sid); } catch (err) { log.error('[Meeting] REST pause failed:', err); }
    }
  }, [isCurrentMeeting]);

  const handleMeetingResume = useCallback(async () => {
    const { sessionId: sid } = useMeetingStore.getState();
    if (sid && !endingSessionRef.current && isCurrentMeeting(sid)) {
      if (sid !== limitedAudioSessionRef.current) sttProviderRef.current?.resume();
      log.info(`stage=resumed sessionId=${sid}`);
      try { await meetingApi.resume(sid); } catch (err) { log.error('[Meeting] REST resume failed:', err); }
    }
  }, [isCurrentMeeting]);

  const handleMeetingEnd = useCallback(async () => {
    const initial = useMeetingStore.getState();
    const sid = initial.sessionId;
    if (!sid || endingSessionRef.current || !isCurrentMeeting(sid)) return;

    endingSessionRef.current = sid;
    const templateId = activeTemplateIdRef.current;
    const sameSession = () => {
      const current = useMeetingStore.getState();
      return current.sessionId === sid && current.sessionCanvasId === initial.sessionCanvasId;
    };

    try {
      setAudioStatusText('마지막 발화와 다이어그램을 저장하는 중입니다.');
      const provider = sttProviderRef.current;
      if (provider?.stopAndFlush) await provider.stopAndFlush();
      else provider?.stop();
      await waitForTranscriptDeliveryRef.current?.();
      const ended = await meetingApi.end(sid);
      if (!sameSession()) return;

      if (ended.summary) {
        setSummary(ended.summary);
      } else if (initial.summaryEnabled) {
        void waitForMeetingSummary(sid, meetingApi.get)
          .then(summary => { if (summary && sameSession()) setSummary(summary); })
          .catch(error => log.warn('[Meeting] summary polling failed:', error));
      }

      if (templateId) {
        void meetingTemplateApi.linkSession(templateId, sid)
          .catch(error => log.warn('[Meeting] linkSession failed:', error));
        activeTemplateIdRef.current = null;
      }

      if (isCurrentMeeting(sid)) {
        try {
          const saved = await meetingHistoryApi.getTranscripts(sid);
          if (isCurrentMeeting(sid)) mergeSavedTranscripts(sid, (saved ?? []).map(toSavedTranscript));
        } catch (error) {
          log.warn('[Meeting] could not refresh the final transcript:', error);
        }
      }

      if (!sameSession()) return;
      if (!isCurrentMeeting(sid)) {
        endMeetingAction();
        return;
      }

      const transcripts = useMeetingStore.getState().transcripts;
      const meetingTitle = initial.title;
      const transcriptTitle = initial.language === 'en' ? 'Meeting transcript' : '회의 전사본';
      const unnamedSpeaker = initial.language === 'en' ? 'Speaker' : '발언자';
      const finalTranscripts = transcripts.filter((t) => t.isFinal);
      if (finalTranscripts.length > 0) {
        const scriptText = finalTranscripts
          .map((t) => {
            const mm = Math.floor(t.startMs / 60000);
            const ss = Math.floor((t.startMs % 60000) / 1000);
            const time = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
            return `[${time}] ${t.speakerName ?? unnamedSpeaker}: ${t.text}`;
          })
          .join('\n');

        const { nodes: currentNodes } = useCanvasStore.getState();
        const maxX = currentNodes.length > 0
          ? Math.max(...currentNodes.map((n) => n.position.x + (n.width ?? 200)))
          : 0;

        // #103: 전사본 노드 — 최소 width 300, height 텍스트 비례
        const transcriptText = `${transcriptTitle} - ${meetingTitle}\n\n${scriptText}`;
        const lineCount = transcriptText.split('\n').length;
        const estimatedHeight = Math.max(100, Math.min(lineCount * 20 + 40, 600));

        addNode({
          type: 'text',
          data: { type: 'text', text: transcriptText },
          position: { x: maxX + 200, y: 0 },
          width: 300,
          height: estimatedHeight,
          style: { width: 300, height: estimatedHeight },
        });

        setMeetingNodesCreated((prev) => prev + 1);
      }

      stopMeetingStreaming();
      setAudioStatusText('');
      endMeetingAction();
      setIsMeetingEndDialogOpen(true);
    } catch (error) {
      log.error('[Meeting] termination failed:', error);
      if (isCurrentMeeting(sid)) {
        const message = '회의를 끝내지 못했습니다. 연결을 확인한 뒤 다시 종료해 주세요.';
        setAudioStatusText(message);
        toast.error(message);
      }
    } finally {
      if (endingSessionRef.current === sid) endingSessionRef.current = null;
    }
  }, [addNode, endMeetingAction, isCurrentMeeting, mergeSavedTranscripts, setAudioStatusText,
    setSummary, stopMeetingStreaming, toSavedTranscript]);

  return {
    belongsToCanvas,
    recordingSpeaker,
    chooseRecordingSpeaker: isMeetingActive && sttProviderRef.current?.canAssignSpeaker ? chooseRecordingSpeaker : undefined,
    sessionId,
    isMeetingActive,
    isLiveAgendaActive: isMeetingActive && agendaMode,
    isMeetingEndDialogOpen: belongsToCanvas && isMeetingEndDialogOpen,
    setIsMeetingEndDialogOpen,
    meetingNodesCreated,
    isStructuring,
    sttConnectionState,
    isSttConnecting,
    handleMeetingStart,
    handleMeetingPause,
    handleMeetingResume,
    handleMeetingEnd,
  };
}
