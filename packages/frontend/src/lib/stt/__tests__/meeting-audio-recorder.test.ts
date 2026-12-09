import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeetingAudioLimitError, MeetingAudioRecorder, type MeetingAudioChunk } from '../meeting-audio-recorder';

class FakeMediaRecorder {
  static current: FakeMediaRecorder;
  static isTypeSupported() { return true; }

  state: RecordingState = 'inactive';
  onstart?: () => void;
  onstop?: () => void;
  ondataavailable?: (event: { data: Blob }) => void;

  constructor() { FakeMediaRecorder.current = this; }

  start() {
    this.state = 'recording';
    this.onstart?.();
  }

  stop() {
    this.state = 'inactive';
    this.emitChunk();
    this.onstop?.();
  }

  emitChunk() {
    this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
  }
}

class TestAudioRecorder extends MeetingAudioRecorder {
  constructor(private readonly send: (chunk: MeetingAudioChunk) => Promise<void>) { super(30); }

  protected upload(chunk: MeetingAudioChunk) { return this.send(chunk); }
}

const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

afterEach(() => {
  vi.unstubAllGlobals();
  if (mediaDevicesDescriptor) Object.defineProperty(navigator, 'mediaDevices', mediaDevicesDescriptor);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('Beta meeting audio limits', () => {
  it('releases the microphone without retrying rejected audio and still allows final flush', async () => {
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ active: true, getTracks: () => [{ stop: stopTrack }] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    const limit = new MeetingAudioLimitError('beta_meeting_limit');
    const send = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(limit);
    const recorder = new TestAudioRecorder(send);
    const errorReported = new Promise<Error>((resolve) => { recorder.onError = resolve; });
    recorder.onEnd = vi.fn();
    recorder.setSessionId('meeting-limited');

    await recorder.start('ko');
    FakeMediaRecorder.current.emitChunk();
    FakeMediaRecorder.current.emitChunk();
    FakeMediaRecorder.current.emitChunk();

    expect(await errorReported).toBe(limit);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(recorder.canAssignSpeaker).toBe(false);
    expect(send.mock.calls.map(([chunk]) => chunk.chunkSeq)).toEqual([1, 2]);
    await expect(recorder.stopAndFlush()).resolves.toBeUndefined();
    expect(recorder.onEnd).toHaveBeenCalledTimes(1);

    await recorder.start('ko');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
