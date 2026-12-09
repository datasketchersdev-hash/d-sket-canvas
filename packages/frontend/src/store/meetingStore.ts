/**
 * Meeting Store
 * Zustand store for meeting session state management
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export interface TranscriptEntry {
  id: string;
  /** #50: Speaker ID from diarization (e.g., "speaker-1") */
  speakerId?: string;
  speakerName?: string;
  speakerColor?: string;
  text: string;
  startMs: number;
  endMs: number;
  isFinal: boolean;
}

export type MeetingStatus = 'idle' | 'waiting' | 'active' | 'paused' | 'ended';

export interface MeetingSummary {
  decisions: string[];
  nextActions: string[];
  openIssues: string[];
}

interface MeetingState {
  // Session
  sessionId: string | null;
  sessionCanvasId: string | null;
  status: MeetingStatus;
  title: string;
  language: string;

  // Options
  transcriptEnabled: boolean;
  summaryEnabled: boolean;
  agendaMode: boolean;

  // Timer
  startedAt: number | null;
  elapsedSeconds: number;
  timerInterval: ReturnType<typeof setInterval> | null;

  // Transcripts
  transcripts: TranscriptEntry[];
  interimText: string;
  audioStatusText: string;

  // Credits
  creditsUsed: number;
  startingCreditsUsed: number;

  // Summary (set after meeting ends)
  summary: MeetingSummary | null;

  // Structuring count (incremented each time meeting:structured WS event fires)
  structuringCount: number;

  // Panel UI
  isPanelOpen: boolean;
}

interface MeetingActions {
  startMeeting: (
    title: string,
    language: string,
    options: {
      transcriptEnabled: boolean;
      summaryEnabled: boolean;
      agendaMode?: boolean;
      canvasId?: string;
      creditsUsed?: number;
    }
  ) => void;
  pauseMeeting: () => void;
  resumeMeeting: () => void;
  endMeeting: () => void;
  addTranscript: (transcript: TranscriptEntry) => void;
  mergeSavedTranscripts: (sessionId: string, transcripts: readonly TranscriptEntry[]) => void;
  updateTranscript: (id: string, partial: Partial<TranscriptEntry>) => void;
  setInterimText: (text: string) => void;
  setAudioStatusText: (text: string) => void;
  setStatus: (status: MeetingStatus) => void;
  setSessionId: (id: string, canvasId: string) => void;
  resetMeeting: () => void;
  startTimer: () => void;
  stopTimer: () => void;
  addCreditsUsed: (amount: number) => void;

  // Summary
  setSummary: (summary: MeetingSummary) => void;

  // Structuring
  incrementStructuring: () => void;

  // Panel
  togglePanel: () => void;
  setPanelOpen: (open: boolean) => void;
}

const initialState: MeetingState = {
  sessionId: null,
  sessionCanvasId: null,
  status: 'idle',
  title: '',
  language: 'ko',

  transcriptEnabled: true,
  summaryEnabled: true,
  agendaMode: false,

  startedAt: null,
  elapsedSeconds: 0,
  timerInterval: null,

  transcripts: [],
  interimText: '',
  audioStatusText: '',

  creditsUsed: 0,
  startingCreditsUsed: 0,

  summary: null,
  structuringCount: 0,
  isPanelOpen: false,
};

const transcriptContent = (entry: TranscriptEntry) =>
  JSON.stringify([entry.text.trim(), entry.startMs, entry.endMs, entry.speakerId ?? null]);
const isLocalTranscript = (entry: TranscriptEntry) => entry.id.startsWith('transcript-');

export const useMeetingStore = create<MeetingState & MeetingActions>()(
  devtools(
    (set, get) => ({
      ...initialState,

      startMeeting: (title, language, options) => {
        const { timerInterval } = get();
        // Clean up any existing timer
        if (timerInterval) {
          clearInterval(timerInterval);
        }

        const startedAt = Date.now();
        const creditsUsed = Math.max(0, options.creditsUsed ?? 0);

        // sessionId는 null로 시작 — REST /meeting/start 응답 후 setSessionId로 설정
        set({
          sessionId: null,
          sessionCanvasId: options.canvasId ?? null,
          status: 'active',
          title,
          language,
          transcriptEnabled: options.transcriptEnabled,
          summaryEnabled: options.summaryEnabled,
          agendaMode: options.agendaMode === true,
          startedAt,
          elapsedSeconds: 0,
          transcripts: [],
          interimText: '',
          audioStatusText: '',
          creditsUsed,
          startingCreditsUsed: creditsUsed,
          timerInterval: null,
          summary: null,
          structuringCount: 0,
        });

        get().startTimer();
      },

      pauseMeeting: () => {
        const { status } = get();
        if (status !== 'active') return;

        get().stopTimer();
        set({ status: 'paused' });
      },

      resumeMeeting: () => {
        const { status, elapsedSeconds } = get();
        if (status !== 'paused') return;

        // startedAt을 경과 시간만큼 뒤로 설정해 타이머가 paused 직전부터 이어지게 함
        const adjustedStartedAt = Date.now() - elapsedSeconds * 1000;
        set({ status: 'active', startedAt: adjustedStartedAt });
        get().startTimer();
      },

      endMeeting: () => {
        const { status } = get();
        if (status !== 'active' && status !== 'paused' && status !== 'waiting') return;

        get().stopTimer();
        set({ status: 'ended', interimText: '' });
      },

      addTranscript: (transcript) => {
        set((state) => {
          const content = transcriptContent(transcript);
          const matchesSavedEntry = state.transcripts.some((entry) => (
            entry.id === transcript.id || (!isLocalTranscript(entry) && transcriptContent(entry) === content)
          ));
          return matchesSavedEntry ? state : { transcripts: [...state.transcripts, transcript] };
        });
      },

      mergeSavedTranscripts: (sessionId, transcripts) => {
        set((state) => {
          if (state.sessionId !== sessionId || transcripts.length === 0) return state;
          const savedContent = new Set(transcripts.map(transcriptContent));
          const retained = state.transcripts.filter((entry) => (
            !isLocalTranscript(entry) || !savedContent.has(transcriptContent(entry))
          ));
          const entries = new Map(retained.map((entry) => [entry.id, entry]));
          let changed = retained.length !== state.transcripts.length;
          for (const saved of transcripts) {
            if (entries.has(saved.id)) continue;
            entries.set(saved.id, saved);
            changed = true;
          }
          return changed ? { transcripts: [...entries.values()].sort((a, b) => a.startMs - b.startMs) } : state;
        });
      },

      updateTranscript: (id, partial) => {
        set((state) => ({
          transcripts: state.transcripts.map((t) =>
            t.id === id ? { ...t, ...partial } : t
          ),
        }));
      },

      setInterimText: (text) => {
        set({ interimText: text });
      },

      setAudioStatusText: (text) => {
        set({ audioStatusText: text });
      },

      setStatus: (status) => {
        set({ status });
      },

      setSessionId: (id, canvasId) => {
        set({ sessionId: id, sessionCanvasId: canvasId });
      },

      resetMeeting: () => {
        const { timerInterval } = get();
        if (timerInterval) {
          clearInterval(timerInterval);
        }
        set(initialState);
      },

      startTimer: () => {
        const { timerInterval: existing } = get();
        if (existing) {
          clearInterval(existing);
        }

        const interval = setInterval(() => {
          const { status, startedAt } = get();
          if (status !== 'active' || !startedAt) return;

          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          set({ elapsedSeconds: elapsed });
        }, 1000);

        set({ timerInterval: interval });
      },

      stopTimer: () => {
        const { timerInterval } = get();
        if (timerInterval) {
          clearInterval(timerInterval);
        }
        set({ timerInterval: null });
      },

      addCreditsUsed: (amount) => {
        set((state) => ({ creditsUsed: state.creditsUsed + amount }));
      },

      setSummary: (summary) => {
        set({ summary });
      },

      incrementStructuring: () => {
        set((state) => ({ structuringCount: state.structuringCount + 1 }));
      },

      togglePanel: () => {
        set((state) => ({ isPanelOpen: !state.isPanelOpen }));
      },

      setPanelOpen: (open) => {
        set({ isPanelOpen: open });
      },
    }),
    { name: 'meeting-store' }
  )
);

// Selector hooks for optimized re-renders
export const useMeetingStatus = () => useMeetingStore((state) => state.status);
export const useMeetingTranscripts = () => useMeetingStore((state) => state.transcripts);
export const useMeetingElapsedSeconds = () => useMeetingStore((state) => state.elapsedSeconds);
export const useIsMeetingActive = () =>
  useMeetingStore((state) => state.status === 'active' || state.status === 'paused');
export const useMeetingInterimText = () => useMeetingStore((state) => state.interimText);
export const useMeetingAudioStatusText = () => useMeetingStore((state) => state.audioStatusText);
export const useMeetingTitle = () => useMeetingStore((state) => state.title);
export const useMeetingCreditsUsed = () => useMeetingStore((state) => state.creditsUsed);
export const useMeetingSummary = () => useMeetingStore((state) => state.summary);
export const useMeetingStructuringCount = () =>
  useMeetingStore((state) => state.structuringCount);
export const useIsMeetingPanelOpen = () => useMeetingStore((state) => state.isPanelOpen);
