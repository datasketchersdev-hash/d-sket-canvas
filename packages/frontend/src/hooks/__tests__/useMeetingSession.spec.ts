/**
 * useMeetingSession Unit Tests — MEETING-PIPELINE-FE-001
 *
 * Verifies STT fallback, live meeting events, reconnection, and the read-only
 * consumption of already committed meeting results.
 */

import { act, renderHook } from '@testing-library/react';
import i18next from 'i18next';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useMeetingSession, waitForMeetingSummary } from '../useMeetingSession';
import { createBestSttProvider } from '@/lib/stt/provider-lifecycle';
import { BackendMeetingAudioStreamProvider, CanvasSTTWebSocketProvider, WebSpeechProvider, WhisperSTTProvider } from '@/lib/stt';
import { MeetingAudioLimitError } from '@/lib/stt/meeting-audio-recorder';
import { meetingApi } from '@/lib/api/ai';
import { meetingHistoryApi } from '@/lib/api/meeting';
import { updateCanvas } from '@/lib/api/canvas';
import { useMeetingStore } from '@/store/meetingStore';
import { useCanvasStore } from '@/store/canvasStore';
import { refreshCommittedCanvas } from '@/lib/canvasPersistence';

// ── Mock dependencies ──
vi.mock('@/store/meetingStore', () => {
  const getState = vi.fn();
  return {
    useMeetingStore: Object.assign(vi.fn((select: (state: unknown) => unknown) => select(getState())), { getState }),
    useIsMeetingActive: vi.fn(() => false),
  };
});

type MockMeetingState = ReturnType<typeof useMeetingStore.getState>;

function setMockMeetingState(overrides: Partial<MockMeetingState> = {}) {
  vi.mocked(useMeetingStore.getState).mockReturnValue({
    status: 'idle',
    sessionId: null,
    sessionCanvasId: 'canvas-1',
    transcripts: [],
    title: '',
    startMeeting: vi.fn(),
    endMeeting: vi.fn(),
    setInterimText: vi.fn(),
    setAudioStatusText: vi.fn(),
    addTranscript: vi.fn(),
    mergeSavedTranscripts: vi.fn(),
    setSummary: vi.fn(),
    incrementStructuring: vi.fn(),
    addCreditsUsed: vi.fn(),
    setSessionId: vi.fn(),
    setPanelOpen: vi.fn(),
    ...overrides,
  } as MockMeetingState);
}

beforeEach(() => {
  setMockMeetingState();
  vi.mocked(useCanvasStore.getState).mockReturnValue({ canvasId: 'canvas-1', nodes: [], edges: [] } as ReturnType<typeof useCanvasStore.getState>);
});

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: Object.assign(vi.fn(() => ({})), {
    getState: vi.fn(() => ({ canvasId: 'canvas-1', nodes: [], edges: [] })),
  }),
}));

vi.mock('@/lib/stt', () => {
  const WebSpeechProvider = vi.fn().mockImplementation(() => ({
    isSupported: true,
    start: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    onResult: null,
    onEnd: null,
    onError: null,
  }));
  const WhisperSTTProvider = vi.fn().mockImplementation(() => ({
    isSupported: false,
    setSessionId: vi.fn(),
    stop: vi.fn(),
  }));
  const CanvasSTTWebSocketProvider = vi.fn().mockImplementation(() => ({
    isSupported: false,
    stop: vi.fn(),
  }));
  const BackendMeetingAudioStreamProvider = vi.fn().mockImplementation(() => ({
    isSupported: false,
    stop: vi.fn(),
    setSessionId: vi.fn(),
    setEmit: vi.fn(),
  }));

  function makeProvider(type: string, config: { wsUrl: string; chunkSeconds: number }) {
    if (type === 'backend-meeting-audio-stream') return new BackendMeetingAudioStreamProvider();
    if (type === 'canvas-stt-ws') return new CanvasSTTWebSocketProvider({ wsUrl: config.wsUrl, chunkSeconds: config.chunkSeconds });
    if (type === 'whisper') return new WhisperSTTProvider(5);
    return new WebSpeechProvider();
  }

  function getBestProviderType(config: { wsUrl: string; chunkSeconds: number; restFallbackEnabled: boolean }): string {
    if ((new BackendMeetingAudioStreamProvider()).isSupported) return 'backend-meeting-audio-stream';
    if ((new CanvasSTTWebSocketProvider({ wsUrl: config.wsUrl, chunkSeconds: config.chunkSeconds })).isSupported) return 'canvas-stt-ws';
    if (config.restFallbackEnabled && (new WhisperSTTProvider(5)).isSupported) return 'whisper';
    return 'webspeech';
  }

  return {
    WebSpeechProvider,
    WhisperSTTProvider,
    CanvasSTTWebSocketProvider,
    BackendMeetingAudioStreamProvider,
    getProvider: vi.fn((type: string, config: { wsUrl: string; chunkSeconds: number }) => makeProvider(type, config)),
    getBestProviderType: vi.fn((config: { wsUrl: string; chunkSeconds: number; restFallbackEnabled: boolean }) => getBestProviderType(config)),
    resetProvider: vi.fn((type: string, config: { wsUrl: string; chunkSeconds: number }) => makeProvider(type, config)),
    destroyAll: vi.fn(),
  };
});

vi.mock('@/lib/api/ai', () => ({
  meetingApi: {
    start: vi.fn().mockResolvedValue({ id: 'mock-session-id' }),
    end: vi.fn().mockResolvedValue({}),
    pause: vi.fn().mockResolvedValue({}),
    resume: vi.fn().mockResolvedValue({}),
    addTranscript: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('@/lib/api/meeting', () => ({
  meetingTemplateApi: {
    buildStartingState: vi.fn().mockResolvedValue({ carryoverNodes: [] }),
    linkSession: vi.fn().mockResolvedValue({}),
  },
  meetingHistoryApi: {
    getTranscripts: vi.fn().mockResolvedValue([]),
    getStructuringRuns: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/lib/canvasPersistence', () => ({
  refreshCommittedCanvas: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/api/canvas', () => ({
  updateCanvas: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/logger', () => ({
  loggers: {
    meeting: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    editor: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  },
}));

vi.mock('@/store/toastStore', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

const mockSttConfig = {
  wsUrl: 'wss://test.example.com/ws/stt',
  provider: 'canvas-stt-ws' as const,
  fallbackProviders: [] as ('canvas-stt-ws' | 'whisper' | 'webspeech')[],
  chunkSeconds: 0,
  restFallbackEnabled: true,
};

vi.mock('@/hooks/useSttConfig', () => ({
  useSttConfig: vi.fn(() => ({ data: mockSttConfig, isLoading: false, error: null })),
}));

const mockCanvasSttProvider = vi.mocked(CanvasSTTWebSocketProvider);
const mockWhisperSttProvider = vi.mocked(WhisperSTTProvider);
const mockWebSpeechProvider = vi.mocked(WebSpeechProvider);
const mockBackendProvider = vi.mocked(BackendMeetingAudioStreamProvider);

describe('useMeetingSession — STT provider selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockBackendProvider.mockImplementation(() => ({
      isSupported: false,
      stop: vi.fn(),
      setSessionId: vi.fn(),
      setEmit: vi.fn(),
    }) as never);
    mockCanvasSttProvider.mockImplementation(() => ({
      isSupported: false,
      stop: vi.fn(),
    }) as never);
    mockWhisperSttProvider.mockImplementation(() => ({
      isSupported: false,
      setSessionId: vi.fn(),
      stop: vi.fn(),
    }) as never);
    mockWebSpeechProvider.mockImplementation(() => ({
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null,
      onEnd: null,
      onError: null,
    }) as never);
  });

  it('prefers canvas-stt-ws when it is supported', () => {
    const canvasProvider = { isSupported: true, stop: vi.fn() };
    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);

    expect(createBestSttProvider(mockSttConfig)).toBe(canvasProvider);
    expect(mockWhisperSttProvider).not.toHaveBeenCalled();
    expect(mockWebSpeechProvider).not.toHaveBeenCalled();
  });

  it('falls back to Whisper before WebSpeech', () => {
    const whisperProvider = { isSupported: true, setSessionId: vi.fn(), stop: vi.fn() };
    mockWhisperSttProvider.mockImplementation(() => whisperProvider as never);

    expect(createBestSttProvider(mockSttConfig)).toBe(whisperProvider);
    expect(mockWebSpeechProvider).not.toHaveBeenCalled();
  });

  it('falls back to WebSpeech when canvas-stt-ws and Whisper are unsupported', () => {
    const webSpeechProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null,
      onEnd: null,
      onError: null,
    };
    mockWebSpeechProvider.mockImplementation(() => webSpeechProvider as never);

    expect(createBestSttProvider(mockSttConfig)).toBe(webSpeechProvider);
  });

  it('prefers backend websocket provider when supported', () => {
    const backendProvider = {
      isSupported: true,
      stop: vi.fn(),
    };
    mockBackendProvider.mockImplementation(() => backendProvider as never);

    expect(createBestSttProvider(mockSttConfig)).toBe(backendProvider);
    expect(mockWhisperSttProvider).not.toHaveBeenCalled();
    expect(mockWebSpeechProvider).not.toHaveBeenCalled();
    expect(mockCanvasSttProvider).not.toHaveBeenCalled();
  });

  it('falls back to canvas-ws when backend provider unsupported', () => {
    const canvasProvider = {
      isSupported: true,
      stop: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null,
      onEnd: null,
      onError: null,
    };
    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);
    const backendProvider = { isSupported: false, stop: vi.fn() };
    mockBackendProvider.mockImplementation(() => backendProvider as never);

    expect(createBestSttProvider(mockSttConfig)).toBe(canvasProvider);
    expect(mockCanvasSttProvider).toHaveBeenCalled();
  });
});

describe('useMeetingSession — canvas-stt runtime fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not open or end a local meeting when the server rejects starting', async () => {
    const startMeeting = vi.fn();
    const setPanelOpen = vi.fn();
    const endMeeting = vi.fn();
    setMockMeetingState({ startMeeting, setPanelOpen, endMeeting });
    const conflict = new Error('Canvas already has an ongoing meeting session.');
    vi.mocked(meetingApi.start).mockRejectedValueOnce(conflict);

    const { result } = renderHook(() => useMeetingSession({
      canvasId: 'canvas-1', wsSocket: null, emitWs: vi.fn(), addNode: vi.fn(),
    }));
    await act(async () => {
      await expect(result.current.handleMeetingStart({
        title: 'New meeting', language: 'ko', transcriptEnabled: true, summaryEnabled: true,
      })).rejects.toBe(conflict);
    });

    expect(startMeeting).not.toHaveBeenCalled();
    expect(setPanelOpen).not.toHaveBeenCalled();
    expect(endMeeting).not.toHaveBeenCalled();
    expect(result.current.sttConnectionState).toBe('disconnected');
  });

  it.each([false, true])('keeps the server session active on microphone start failure (async=%s)', async asyncFailure => {
    const startMeeting = vi.fn();
    const setAudioStatusText = vi.fn();
    const setPanelOpen = vi.fn();
    const endMeeting = vi.fn();
    setMockMeetingState({ startMeeting, setAudioStatusText, setPanelOpen, endMeeting });
    const microphoneError = new DOMException('Permission denied', 'NotAllowedError');
    const translated = vi.spyOn(i18next, 't').mockReturnValue('사이트의 마이크 권한을 확인해 주세요.');
    const backendProvider = {
      isSupported: true, stop: vi.fn(), setSessionId: vi.fn(), setEmit: vi.fn(),
      start: asyncFailure ? vi.fn().mockRejectedValue(microphoneError) : vi.fn(() => { throw microphoneError; }),
    };
    mockBackendProvider.mockImplementation(() => backendProvider as never);
    vi.mocked(meetingApi.start).mockResolvedValueOnce({ id: 'accepted-session', status: 'active' });

    try {
      const { result, unmount } = renderHook(() => useMeetingSession({
        canvasId: 'canvas-1', wsSocket: null, emitWs: vi.fn(), addNode: vi.fn(),
      }));
      await act(async () => {
        await result.current.handleMeetingStart({
          title: 'New meeting', language: 'ko', transcriptEnabled: true, summaryEnabled: true,
        });
      });

      expect(startMeeting).toHaveBeenCalledTimes(1);
      expect(setPanelOpen).toHaveBeenCalledWith(true);
      expect(endMeeting).not.toHaveBeenCalled();
      expect(result.current.sttConnectionState).toBe('disconnected');
      expect(result.current.isSttConnecting).toBe(false);
      expect(translated).toHaveBeenCalledWith('meeting:startDialog.microphonePermission');
      expect(setAudioStatusText).toHaveBeenCalledWith('사이트의 마이크 권한을 확인해 주세요.');
      unmount();
    } finally {
      translated.mockRestore();
      mockBackendProvider.mockImplementation(() => ({ isSupported: false, stop: vi.fn() }) as never);
    }
  });

  it('does not route audio to a different provider when a legacy socket reports unavailable', async () => {
    const canvasProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null as null | ((result: never) => void),
      onEnd: null as null | (() => void),
      onError: null as null | ((error: Error) => void),
    };
    const whisperProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      setSessionId: vi.fn(),
      onResult: null as null | ((result: never) => void),
      onEnd: null as null | (() => void),
      onError: null as null | ((error: Error) => void),
    };

    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);
    mockWhisperSttProvider.mockImplementation(() => whisperProvider as never);
    vi.mocked(meetingApi.start).mockResolvedValueOnce({ id: 'session-for-fallback' });

    const { result, unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: null,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleMeetingStart({
        title: 'Daily sync',
        language: 'ko',
        transcriptEnabled: true,
        summaryEnabled: true,
      });
    });

    expect(canvasProvider.start).toHaveBeenCalledWith('ko');

    act(() => {
      canvasProvider.onError?.(new Error('CANVAS_STT_WS_UNAVAILABLE'));
    });

    expect(whisperProvider.setSessionId).not.toHaveBeenCalled();
    expect(whisperProvider.start).not.toHaveBeenCalled();
    expect(result.current.sttConnectionState).toBe('disconnected');

    unmount();
  });

  it('starts non-session provider only once when meeting API start resolves after pre-start', async () => {
    const canvasProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null as null | ((result: never) => void),
      onEnd: null as null | (() => void),
      onError: null as null | ((error: Error) => void),
    };
    const emitWs = vi.fn().mockReturnValue(false);
    vi.mocked(meetingApi.start).mockResolvedValueOnce({ id: 'session-for-once' });

    mockBackendProvider.mockImplementation(() => ({ isSupported: false, stop: vi.fn() }) as never);
    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);

    const { result, unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-once',
        wsSocket: null,
        emitWs,
        addNode: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleMeetingStart({
        title: 'Duplicate start check',
        language: 'ko',
        transcriptEnabled: true,
        summaryEnabled: true,
      });
    });

    expect(canvasProvider.start).toHaveBeenCalledTimes(1);
    expect(canvasProvider.start).toHaveBeenCalledWith('ko');
    unmount();
  });

  it('waits for server creation before opening the meeting and sending early transcripts', async () => {
    const emitWs = vi.fn().mockReturnValue(false);
    const { meetingApi } = await import('@/lib/api/ai');
    vi.clearAllMocks();
    vi.mocked(meetingApi.addTranscript).mockClear();

    let resolveStart: (value: { id: string }) => void = () => {};
    const startPromise = new Promise<{ id: string }>((resolve) => {
      resolveStart = resolve;
    });
    vi.mocked(meetingApi.start).mockReturnValue(startPromise as never);
    const startMeeting = vi.fn();
    const setPanelOpen = vi.fn();
    setMockMeetingState({ status: 'ended', sessionId: 'previous-session', startMeeting, setPanelOpen });

    const canvasProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null as null | ((result: never) => void),
      onEnd: null as null | (() => void),
      onError: null as null | ((error: Error) => void),
    };
    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);

    const { result, unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: null,
        emitWs,
        addNode: vi.fn(),
      }),
    );

    const startHandle = result.current.handleMeetingStart({
      title: 'Queue test',
      language: 'ko',
      transcriptEnabled: true,
      summaryEnabled: true,
    });

    expect(canvasProvider.start).toHaveBeenCalled();
    expect(startMeeting).not.toHaveBeenCalled();
    expect(setPanelOpen).not.toHaveBeenCalled();
    act(() => {
      canvasProvider.onResult?.({
        isFinal: true,
        text: 'hello queue',
        startMs: 500,
        endMs: 800,
        confidence: 0.91,
      } as never);
    });
    expect(meetingApi.addTranscript).not.toHaveBeenCalled();

    act(() => {
      resolveStart({ id: 'queued-session' });
    });

    await act(async () => {
      await startHandle;
    });

    expect(emitWs).not.toHaveBeenCalled();
    expect(startMeeting).toHaveBeenCalledTimes(1);
    expect(setPanelOpen).toHaveBeenCalledWith(true);
    expect(meetingApi.addTranscript).toHaveBeenCalledWith('queued-session', {
      text: 'hello queue',
      startMs: 500,
      endMs: 800,
      confidence: 0.91,
      mindmapMode: false,
    });

    unmount();
  });

  it('marks STT state as connected when provider emits onConnected', async () => {
    const canvasProvider = {
      isSupported: true,
      start: vi.fn(),
      stop: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null as null | ((result: never) => void),
      onEnd: null as null | (() => void),
      onError: null as null | ((error: Error) => void),
      onConnected: null as null | (() => void),
    };
    mockCanvasSttProvider.mockImplementation(() => canvasProvider as never);

    const { result, unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: null,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleMeetingStart({
        title: 'Connectivity test',
        language: 'ko',
        transcriptEnabled: true,
        summaryEnabled: true,
      });
    });

    expect(result.current.sttConnectionState).toBe('connecting');
    act(() => {
      canvasProvider.onConnected?.();
    });
    expect(result.current.sttConnectionState).toBe('connected');

    unmount();
  });

  it('preserves accepted transcripts and lets the host end after a terminal audio limit', async () => {
    const provider = {
      isSupported: true, start: vi.fn(), stop: vi.fn(), stopAndFlush: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(), resume: vi.fn(), setSessionId: vi.fn(), setEmit: vi.fn(),
      onError: null as null | ((error: Error) => void), onConnected: null as null | (() => void),
    };
    const previousBackendProvider = mockBackendProvider.getMockImplementation();
    mockBackendProvider.mockImplementation(() => provider as never);
    vi.mocked(meetingApi.start).mockResolvedValueOnce({ id: 'beta-session', status: 'active', creditsUsed: 0 });
    const state = useMeetingStore.getState();
    vi.mocked(state.setSessionId).mockImplementation((id) => {
      Object.assign(state, { status: 'active', sessionId: id });
    });
    const handlers = new Map<string, (data: unknown) => void>();
    const wsSocket = {
      connected: false,
      on: vi.fn((event: string, handler: (data: unknown) => void) => { handlers.set(event, handler); }),
      off: vi.fn(),
    };
    const { result } = renderHook(() => useMeetingSession({
      canvasId: 'canvas-1', wsSocket: wsSocket as never, emitWs: vi.fn(), addNode: vi.fn(),
    }));
    try {
      await act(async () => {
        await result.current.handleMeetingStart({
          title: 'Beta meeting', language: 'ko', transcriptEnabled: true, summaryEnabled: true, agendaMode: true,
        });
      });
    } finally {
      if (previousBackendProvider) mockBackendProvider.mockImplementation(previousBackendProvider);
    }
    const sessionId = state.sessionId;
    expect(sessionId).toBeTruthy();
    expect(state.startMeeting).toHaveBeenCalledWith('Beta meeting', 'ko', expect.objectContaining({
      summaryEnabled: true, creditsUsed: 0,
    }));
    act(() => {
      provider.onError?.(new MeetingAudioLimitError('beta_minutes_exhausted'));
      provider.onConnected?.();
      handlers.get('stt:processing')?.({ sessionId });
      handlers.get('meeting:transcript')?.({
        sessionId, transcript: { id: 'accepted-tail', text: 'Accepted before limit', startMs: 0, endMs: 300 },
      });
    });
    expect(state.setAudioStatusText).toHaveBeenLastCalledWith(i18next.t('meeting:startDialog.betaMinutesExhausted'));
    expect(state.mergeSavedTranscripts).toHaveBeenCalledWith(
      sessionId, [expect.objectContaining({ id: 'accepted-tail', text: 'Accepted before limit' })],
    );
    expect(result.current.sttConnectionState).toBe('disconnected');
    expect(provider.start).toHaveBeenCalledOnce();
    await act(async () => { await result.current.handleMeetingResume(); });
    expect(provider.resume).not.toHaveBeenCalled();
    await act(async () => { await result.current.handleMeetingEnd(); });
    expect(meetingApi.end).toHaveBeenCalledWith(sessionId);
  });

  it('applies server transcript and audio status events from the queued STT pipeline', () => {
    const handlers = new Map<string, (data: never) => void>();
    const addTranscript = vi.fn();
    const setAudioStatusText = vi.fn();

    setMockMeetingState({
      status: 'active',
      sessionId: 'session-1',
      setAudioStatusText,
      addTranscript,
    });

    const wsSocket = {
      on: vi.fn((event: string, handler: (data: never) => void) => {
        handlers.set(event, handler);
      }),
      off: vi.fn(),
    };
    mockCanvasSttProvider.mockImplementation(() => ({
      isSupported: false,
      stop: vi.fn(),
    }) as never);
    mockWhisperSttProvider.mockImplementation(() => ({
      isSupported: false,
      stop: vi.fn(),
      setSessionId: vi.fn(),
    }) as never);

    const { unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: wsSocket as never,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    act(() => {
      handlers.get('stt:processing')?.({ sessionId: 'session-1' } as never);
      handlers.get('meeting:transcript')?.({
        sessionId: 'session-1',
        transcript: { text: 'server transcript', startMs: 100, endMs: 600, confidence: 0.9 },
      } as never);
    });

    expect(setAudioStatusText).toHaveBeenCalledWith('음성 분석 중');
    expect(addTranscript).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'server transcript',
        isFinal: true,
        startMs: 100,
        endMs: 600,
      }),
    );

    unmount();
  });

  it('stops STT stream immediately when meeting summary arrives', () => {
    const handlers = new Map<string, (data: never) => void>();
    const sttStop = vi.fn();
    const endMeeting = vi.fn();
    const setSummary = vi.fn();
    const setInterimText = vi.fn();

    setMockMeetingState({
      status: 'active',
      sessionId: 'session-1',
      endMeeting,
      setInterimText,
      setSummary,
    });

    mockWebSpeechProvider.mockImplementation(() => ({
      isSupported: true,
      start: vi.fn(),
      stop: sttStop,
      pause: vi.fn(),
      resume: vi.fn(),
      onResult: null,
      onEnd: null,
      onError: null,
    }) as never);

    const wsSocket = {
      on: vi.fn((event: string, handler: (data: never) => void) => {
        handlers.set(event, handler);
      }),
      off: vi.fn(),
    };

    const { unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: wsSocket as never,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    act(() => {
      handlers.get('meeting:summary')?.({
        sessionId: 'session-1',
        summary: {
          decisions: ['Decision A'],
          nextActions: ['Action A'],
          openIssues: [],
        },
      } as never);
    });

    expect(sttStop).toHaveBeenCalledTimes(1);
    expect(setSummary).toHaveBeenCalledWith({
      decisions: ['Decision A'],
      nextActions: ['Action A'],
      openIssues: [],
    });
    expect(endMeeting).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('ignores summary events for a different or missing session id', () => {
    const handlers = new Map<string, (data: never) => void>();
    const setSummary = vi.fn();
    const endMeeting = vi.fn();

    setMockMeetingState({
      status: 'active',
      sessionId: 'session-1',
      endMeeting,
      setSummary,
    });

    const wsSocket = {
      on: vi.fn((event: string, handler: (data: never) => void) => {
        handlers.set(event, handler);
      }),
      off: vi.fn(),
    };

    renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: wsSocket as never,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    act(() => {
      handlers.get('meeting:summary')?.({
        sessionId: 'old-session',
        summary: { decisions: ['Old'], nextActions: [], openIssues: [] },
      } as never);
      handlers.get('meeting:summary')?.({
        summary: { decisions: ['Missing'], nextActions: [], openIssues: [] },
      } as never);
    });

    expect(setSummary).not.toHaveBeenCalled();
    expect(endMeeting).not.toHaveBeenCalled();
  });

  it('does not mark the meeting ended when the hook unmounts', () => {
    const endMeeting = vi.fn();

    setMockMeetingState({
      status: 'active',
      sessionId: 'session-1',
      endMeeting,
    });

    const wsSocket = { on: vi.fn(), off: vi.fn() };

    const { unmount } = renderHook(() =>
      useMeetingSession({
        canvasId: 'canvas-1',
        wsSocket: wsSocket as never,
        emitWs: vi.fn(),
        addNode: vi.fn(),
      }),
    );

    unmount();

    expect(endMeeting).not.toHaveBeenCalled();
  });

});

describe('meeting termination', () => {
  const transcript = { id: 'final-1', text: '마지막 발언', startMs: 500, endMs: 800, isFinal: true };
  const stopAndFlush = vi.fn(async (): Promise<void> => {});

  beforeEach(() => {
    vi.clearAllMocks();
    setMockMeetingState({ status: 'active', sessionId: 'session-ending', summaryEnabled: false, transcripts: [transcript] });
    stopAndFlush.mockReset().mockResolvedValue(undefined);
    mockBackendProvider.mockImplementation(() => ({ isSupported: false, stop: vi.fn() }) as never);
    mockCanvasSttProvider.mockImplementation(() => ({ isSupported: false, stop: vi.fn() }) as never);
    mockWhisperSttProvider.mockImplementation(() => ({ isSupported: false, stop: vi.fn() }) as never);
    mockWebSpeechProvider.mockImplementation(() => ({ isSupported: true, stop: vi.fn(), stopAndFlush }) as never);
  });

  function mount() {
    const addNode = vi.fn();
    return {
      ...renderHook(() => useMeetingSession({ canvasId: 'canvas-1', wsSocket: null, emitWs: vi.fn(), addNode })),
      addNode,
    };
  }

  it('waits for acknowledgement of the final audio before asking the server to end', async () => {
    let uploaded!: () => void;
    stopAndFlush.mockReturnValueOnce(new Promise<void>(resolve => { uploaded = resolve; }));
    vi.mocked(meetingApi.end).mockResolvedValueOnce({ id: 'session-ending', status: 'ended' });
    const { result, addNode } = mount();
    await act(async () => {
      const ending = result.current.handleMeetingEnd();
      expect(stopAndFlush).toHaveBeenCalledOnce();
      expect(meetingApi.end).not.toHaveBeenCalled();
      uploaded();
      await ending;
    });
    expect(meetingApi.end).toHaveBeenCalledWith('session-ending');
    expect(addNode).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ text: expect.stringContaining(transcript.text) }),
    }));
  });

  it('finishes the original meeting without adding its transcript or dialog to a different canvas', async () => {
    let respond!: (value: { id: string; status: string }) => void;
    vi.mocked(meetingApi.end).mockReturnValueOnce(new Promise(resolve => { respond = resolve; }));
    const { result, addNode } = mount();
    const finish = useMeetingStore.getState().endMeeting;
    await act(async () => {
      const ending = result.current.handleMeetingEnd();
      await vi.waitFor(() => expect(meetingApi.end).toHaveBeenCalledOnce());
      vi.mocked(useCanvasStore.getState).mockReturnValue({
        canvasId: 'canvas-2', nodes: [], edges: [],
      } as ReturnType<typeof useCanvasStore.getState>);
      respond({ id: 'session-ending', status: 'ended' });
      await ending;
    });
    expect(finish).toHaveBeenCalledOnce();
    expect(addNode).not.toHaveBeenCalled();
    expect(result.current.isMeetingEndDialogOpen).toBe(false);
  });

  it('labels the transcript in the meeting language', async () => {
    setMockMeetingState({
      status: 'active', sessionId: 'session-ending', summaryEnabled: false,
      title: 'Launch review', language: 'en', transcripts: [{ ...transcript, text: 'We will launch on Friday.' }],
    });
    vi.mocked(meetingApi.end).mockResolvedValueOnce({ id: 'session-ending', status: 'ended' });
    const { result, addNode } = mount();
    await act(async () => { await result.current.handleMeetingEnd(); });
    expect(addNode).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        text: 'Meeting transcript - Launch review\n\n[00:00] Speaker: We will launch on Friday.',
      }),
    }));
  });

  it('keeps the meeting active when end fails and permits an explicit retry', async () => {
    vi.mocked(meetingApi.end).mockRejectedValueOnce(new Error('Retry the end request'))
      .mockResolvedValueOnce({ id: 'session-ending', status: 'ended' });
    const { result, addNode } = mount();
    const finish = useMeetingStore.getState().endMeeting;
    await act(async () => { await result.current.handleMeetingEnd(); });
    expect(finish).not.toHaveBeenCalled();
    expect(addNode).not.toHaveBeenCalled();
    await act(async () => { await result.current.handleMeetingEnd(); });
    expect(finish).toHaveBeenCalledOnce();
  });
});

describe('committed meeting recovery', () => {
  type JoinAck = (error: Error | null, ack?: { success: boolean }) => void;

  function mountMeeting({ connected = true, canvasId = 'canvas-1' } = {}) {
    const handlers = new Map<string, (data?: unknown) => void>();
    const emit = vi.fn((_name: string, _data: { sessionId: string }, _ack: JoinAck) => {});
    const socket = {
      connected,
      timeout: vi.fn(() => ({ emit })),
      on: vi.fn((name: string, handler: (data?: unknown) => void) => { handlers.set(name, handler); }),
      off: vi.fn((name: string) => { handlers.delete(name); }),
    };
    const addNode = vi.fn();
    const hook = renderHook(() => useMeetingSession({
      canvasId,
      wsSocket: socket as never,
      emitWs: vi.fn(),
      addNode,
    }));
    return { ...hook, handlers, emit, socket, addNode };
  }

  const liveEvent = {
    sessionId: 'session-1',
    eventId: 'event-1',
    runIndex: 1,
    canvasVersion: 6,
    creditsUsed: 2,
    result: {
      additions: [{ id: 'saved-node', type: 'node' as const }],
      modifications: [{ id: 'manual-node', updates: { text: 'proposed change' } }],
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    setMockMeetingState({ status: 'active', sessionId: 'session-1' });
  });

  it('counts a committed result once and refreshes by version without mutating or saving the canvas', () => {
    const { incrementStructuring, addCreditsUsed } = useMeetingStore.getState();
    const { result, handlers, addNode } = mountMeeting();

    act(() => {
      handlers.get('meeting:structured')?.({ ...liveEvent, sessionId: 'old-session' });
      handlers.get('meeting:structured')?.(liveEvent);
      handlers.get('meeting:structured')?.(liveEvent);
    });

    expect(incrementStructuring).toHaveBeenCalledOnce();
    expect(addCreditsUsed).toHaveBeenCalledOnce();
    expect(addCreditsUsed).toHaveBeenCalledWith(2);
    expect(result.current.meetingNodesCreated).toBe(1);
    expect(refreshCommittedCanvas).toHaveBeenCalledOnce();
    expect(refreshCommittedCanvas).toHaveBeenCalledWith('canvas-1', 6);
    expect(addNode).not.toHaveBeenCalled();
    expect(updateCanvas).not.toHaveBeenCalled();
  });

  it('recovers saved transcripts and the latest canvas version without replaying graph edits', async () => {
    const { incrementStructuring, mergeSavedTranscripts } = useMeetingStore.getState();
    const transcript = {
      id: 'saved-transcript',
      sessionId: 'session-1',
      text: '저장된 발언',
      startMs: 100,
      endMs: 300,
      speakerId: 'speaker-1',
      speakerName: '화자 1',
      speakerColor: null,
      confidence: 0.9,
      isStructured: true,
      createdAt: '2026-12-02T00:00:00.000Z',
    };
    vi.mocked(meetingHistoryApi.getTranscripts).mockResolvedValueOnce([]).mockResolvedValueOnce([transcript]);
    vi.mocked(meetingHistoryApi.getStructuringRuns).mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 'event-1', sessionId: 'session-1', runIndex: 1, result: liveEvent.result, createdAt: transcript.createdAt, canvasVersion: 6 },
      { id: 'event-2', sessionId: 'session-1', runIndex: 2, result: { additions: [{ id: 'missed-node', type: 'node' }] }, createdAt: transcript.createdAt, canvasVersion: 7 },
      { id: 'legacy-summary', offsetMs: 500, addedNodeCount: 1 },
    ]);

    const { result, handlers, emit, addNode, socket } = mountMeeting();
    expect(emit).toHaveBeenCalledOnce();
    expect(emit.mock.calls[0]?.slice(0, 2)).toEqual(['meeting:join', { sessionId: 'session-1' }]);

    await act(async () => {
      emit.mock.calls[0]?.[2](null, { success: true });
      handlers.get('meeting:structured')?.(liveEvent);
    });
    vi.mocked(refreshCommittedCanvas).mockClear();
    socket.connected = false;
    act(() => { handlers.get('disconnect')?.(); });
    socket.connected = true;
    await act(async () => {
      handlers.get('connect')?.();
      emit.mock.calls[1]?.[2](null, { success: true });
    });

    expect(emit).toHaveBeenCalledTimes(2);
    expect(meetingHistoryApi.getTranscripts).toHaveBeenCalledTimes(2);
    expect(mergeSavedTranscripts).toHaveBeenLastCalledWith('session-1', [expect.objectContaining({
      id: 'saved-transcript', speakerId: 'speaker-1', isFinal: true,
    })]);
    expect(incrementStructuring).toHaveBeenCalledTimes(2);
    expect(result.current.meetingNodesCreated).toBe(2);
    expect(addNode).not.toHaveBeenCalled();
    expect(refreshCommittedCanvas).toHaveBeenCalledOnce();
    expect(refreshCommittedCanvas).toHaveBeenCalledWith('canvas-1', 7);
  });

  it('does not join a meeting from a different canvas or apply a stale join acknowledgement', () => {
    const other = mountMeeting({ canvasId: 'canvas-2' });
    expect(other.emit).not.toHaveBeenCalled();
    other.unmount();

    const { handlers, socket, emit } = mountMeeting({ connected: false });
    expect(emit).not.toHaveBeenCalled();
    socket.connected = true;
    act(() => { handlers.get('connect')?.(); });
    setMockMeetingState({ status: 'active', sessionId: 'session-2' });
    act(() => { emit.mock.calls[0]?.[2](null, { success: true }); });

    expect(meetingHistoryApi.getTranscripts).not.toHaveBeenCalled();
    expect(meetingHistoryApi.getStructuringRuns).not.toHaveBeenCalled();
  });
});

describe('waitForMeetingSummary', () => {
  it('polls until a summary is available', async () => {
    const summary = { decisions: ['D1'], nextActions: ['A1'], openIssues: [] };
    const fetchSession = vi
      .fn()
      .mockResolvedValueOnce({ summary: null })
      .mockResolvedValueOnce({ summary });

    await expect(
      waitForMeetingSummary('session-1', fetchSession, { attempts: 3, intervalMs: 0 }),
    ).resolves.toEqual(summary);
    expect(fetchSession).toHaveBeenCalledTimes(2);
    expect(fetchSession).toHaveBeenCalledWith('session-1');
  });

  it('returns null when the summary is still unavailable after all attempts', async () => {
    const fetchSession = vi.fn().mockResolvedValue({ summary: null });

    await expect(
      waitForMeetingSummary('session-1', fetchSession, { attempts: 2, intervalMs: 0 }),
    ).resolves.toBeNull();
    expect(fetchSession).toHaveBeenCalledTimes(2);
  });
});
