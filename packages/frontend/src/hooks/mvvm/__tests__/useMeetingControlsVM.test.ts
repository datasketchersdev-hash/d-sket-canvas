import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { useMeetingControlsVM } from '@/hooks/mvvm/useMeetingControlsVM';

let meetingStatus: 'idle' | 'waiting' | 'active' | 'paused' | 'ended' = 'idle';
let isRecording = false;
let recStatus: 'idle' | 'recording' | 'uploading' = 'idle';

const mockStopRecording = vi.fn(() => Promise.resolve());
const mockStartRecording = vi.fn(() => Promise.resolve());
const mockPauseMeeting = vi.fn();
const mockResumeMeeting = vi.fn();
const mockEndMeeting = vi.fn();

vi.mock('@/store/meetingStore', () => ({
  useMeetingStore: (select: (state: Record<string, unknown>) => unknown) => select({
    pauseMeeting: mockPauseMeeting,
    resumeMeeting: mockResumeMeeting,
    endMeeting: mockEndMeeting,
  }),
  useMeetingStatus: () => meetingStatus,
  useMeetingElapsedSeconds: () => 0,
  useMeetingInterimText: () => '',
  useMeetingAudioStatusText: () => '',
  useMeetingTitle: () => '회의',
  useMeetingCreditsUsed: () => 0,
  useMeetingTranscripts: () => [],
}));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

vi.mock('@/hooks/useMeetingRecorder', () => ({
  useMeetingRecorder: () => ({
    isRecording,
    status: recStatus,
    startRecording: mockStartRecording,
    stopRecording: mockStopRecording,
  }),
}));

describe('useMeetingControlsVM', () => {
  beforeEach(() => {
    meetingStatus = 'active';
    isRecording = false;
    recStatus = 'idle';
    mockStopRecording.mockClear();
    mockStartRecording.mockClear();
    mockPauseMeeting.mockClear();
    mockResumeMeeting.mockClear();
    mockEndMeeting.mockClear();
    vi.clearAllMocks();
  });

  it('does not stop recording while meeting is active', () => {
    isRecording = true;
    recStatus = 'recording';

    renderHook(() => useMeetingControlsVM({ sessionId: 'session-1' }));

    expect(mockStopRecording).not.toHaveBeenCalled();
  });

  it('does not auto-start optional recording when meeting becomes active', () => {
    renderHook(() => useMeetingControlsVM({ sessionId: 'session-1' }));

    expect(mockStartRecording).not.toHaveBeenCalled();
  });

  it('stops recording when meeting status changes to ended', async () => {
    isRecording = true;
    recStatus = 'recording';

    const { rerender } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1' }));
    expect(mockStopRecording).not.toHaveBeenCalled();

    meetingStatus = 'ended';
    rerender();

    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps status-driven auto-stop from active to idle as well', async () => {
    isRecording = true;
    recStatus = 'recording';

    const { rerender } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1' }));
    meetingStatus = 'idle';
    rerender();

    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
  });

  it('stops recording before ending locally when no callback is supplied', async () => {
    isRecording = false;
    recStatus = 'idle';

    const { result } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1' }));
    await act(async () => {
      await result.current.handleEnd();
    });

    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(mockEndMeeting).toHaveBeenCalledTimes(1);
    expect(mockStopRecording.mock.invocationCallOrder[0]).toBeLessThan(mockEndMeeting.mock.invocationCallOrder[0]!);
  });

  it('waits for the recorder and the authoritative callback, ignoring concurrent end requests', async () => {
    const recorderStopped = deferred();
    const endConfirmed = deferred();
    mockStopRecording.mockReturnValueOnce(recorderStopped.promise);
    const onEnd = vi.fn(() => endConfirmed.promise);
    const { result } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1', onEnd }));

    const ending = result.current.handleEnd();
    await result.current.handleEnd();
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
    expect(mockEndMeeting).not.toHaveBeenCalled();

    recorderStopped.resolve();
    await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    await result.current.handleEnd();
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(mockEndMeeting).not.toHaveBeenCalled();

    endConfirmed.resolve();
    await ending;
    expect(mockEndMeeting).not.toHaveBeenCalled();
  });

  it('allows retry after an authoritative termination failure without ending locally', async () => {
    const onEnd = vi.fn().mockRejectedValueOnce(new Error('Could not finish')).mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1', onEnd }));

    await expect(result.current.handleEnd()).rejects.toThrow('Could not finish');
    expect(mockEndMeeting).not.toHaveBeenCalled();
    await expect(result.current.handleEnd()).resolves.toBeUndefined();

    expect(mockStopRecording).toHaveBeenCalledTimes(2);
    expect(onEnd).toHaveBeenCalledTimes(2);
    expect(mockEndMeeting).not.toHaveBeenCalled();
  });

  it('keeps the local pause and resume actions before calling their callbacks', () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    const { result } = renderHook(() => useMeetingControlsVM({ sessionId: 'session-1', onPause, onResume }));

    result.current.handlePause();
    result.current.handleResume();

    expect(mockPauseMeeting.mock.invocationCallOrder[0]).toBeLessThan(onPause.mock.invocationCallOrder[0]!);
    expect(mockResumeMeeting.mock.invocationCallOrder[0]).toBeLessThan(onResume.mock.invocationCallOrder[0]!);
  });
});
