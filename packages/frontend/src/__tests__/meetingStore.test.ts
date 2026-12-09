import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useMeetingStore, type TranscriptEntry } from '@/store/meetingStore';

const speech = (id: string, overrides: Partial<TranscriptEntry> = {}): TranscriptEntry => ({
  id,
  text: '결제 점검',
  startMs: 4_000,
  endMs: 5_000,
  isFinal: true,
  ...overrides,
});

describe('meeting credit display', () => {
  afterEach(() => useMeetingStore.getState().resetMeeting());

  it.each([[0, 0], [5, 5], [undefined, 0]])(
    'starts with the server charge %s independently of summary settings',
    (creditsUsed, expected) => {
      const { startMeeting } = useMeetingStore.getState();
      startMeeting('Credit test', 'ko', {
        transcriptEnabled: true,
        summaryEnabled: true,
        ...(creditsUsed === undefined ? {} : { creditsUsed }),
      });
      expect(useMeetingStore.getState()).toMatchObject({ creditsUsed: expected, startingCreditsUsed: expected });
    },
  );
});

describe('meeting transcript recovery', () => {
  beforeEach(() => {
    useMeetingStore.getState().resetMeeting();
    useMeetingStore.getState().setSessionId('meeting-1', 'canvas-1');
  });

  it('merges live and recovered rows by saved ID and replaces a matching local echo', () => {
    const { addTranscript, mergeSavedTranscripts } = useMeetingStore.getState();
    const saved = speech('saved-1');
    const earlier = speech('saved-earlier', { text: '공개 범위', startMs: 1_000, endMs: 2_000 });
    addTranscript(speech('transcript-local'));
    addTranscript(speech('transcript-local-repeat'));
    mergeSavedTranscripts('meeting-1', [saved]);
    mergeSavedTranscripts('meeting-1', [earlier, saved]);
    addTranscript(speech('transcript-late-echo'));

    expect(useMeetingStore.getState().transcripts).toEqual([earlier, saved]);
  });

  it('keeps overlapping speakers and ignores a response for an older session', () => {
    const { mergeSavedTranscripts } = useMeetingStore.getState();
    const first = speech('saved-1', { speakerId: 'speaker-1' });
    const second = speech('saved-2', { speakerId: 'speaker-2' });
    mergeSavedTranscripts('meeting-1', [first, second]);
    mergeSavedTranscripts('old-meeting', [speech('old-row')]);

    expect(useMeetingStore.getState().transcripts).toEqual([first, second]);
  });
});
