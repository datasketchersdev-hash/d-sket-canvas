import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CanvasSTTWebSocketProvider } from '../canvas-stt-ws-provider';

type WebSocketHandler = ((event?: Event) => void) | null;

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  binaryType: BinaryType = 'blob';
  readyState = MockWebSocket.CONNECTING;
  onopen: WebSocketHandler = null;
  onclose: WebSocketHandler = null;
  onerror: WebSocketHandler = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  send = vi.fn();

  constructor(readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }
}

class MockAudioWorkletNode {
  static instances: MockAudioWorkletNode[] = [];

  port = {
    onmessage: null as ((event: MessageEvent<ArrayBuffer>) => void) | null,
    close: vi.fn(),
  };
  connect = vi.fn();
  disconnect = vi.fn();

  constructor() {
    MockAudioWorkletNode.instances.push(this);
  }
}

const addModule = vi.fn().mockResolvedValue(undefined);
const createMediaStreamSource = vi.fn(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
}));
const createGain = vi.fn(() => ({
  gain: { value: 1 },
  connect: vi.fn(),
}));
const closeAudioContext = vi.fn().mockResolvedValue(undefined);
const stopTrack = vi.fn();
const getUserMedia = vi.fn().mockResolvedValue({
  getTracks: () => [{ stop: stopTrack }],
});

class MockAudioContext {
  audioWorklet = { addModule };
  destination = {};
  close = closeAudioContext;
  createMediaStreamSource = createMediaStreamSource;
  createGain = createGain;

  constructor(readonly options?: AudioContextOptions) {}
}

describe('CanvasSTTWebSocketProvider', () => {
  const originalWebSocket = globalThis.WebSocket;
  const originalAudioContext = globalThis.AudioContext;
  const originalAudioWorkletNode = globalThis.AudioWorkletNode;
  const originalMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    MockWebSocket.instances = [];
    MockAudioWorkletNode.instances = [];

    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: MockWebSocket,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    });
    Object.defineProperty(globalThis, 'AudioWorkletNode', {
      configurable: true,
      value: MockAudioWorkletNode,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: originalWebSocket,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: originalAudioContext,
    });
    Object.defineProperty(globalThis, 'AudioWorkletNode', {
      configurable: true,
      value: originalAudioWorkletNode,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  it('starts the audio worklet pipeline and streams PCM chunks over an open WebSocket', async () => {
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });

    await provider.start('ko');
    MockWebSocket.instances[0].open();

    const chunk = new ArrayBuffer(8);
    MockAudioWorkletNode.instances[0].port.onmessage?.(
      new MessageEvent('message', { data: chunk }),
    );

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].binaryType).toBe('arraybuffer');
    expect(MockWebSocket.instances[0].send).toHaveBeenCalledWith(chunk);
  });

  it('notifies connection readiness on socket open', async () => {
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });
    const onConnected = vi.fn();
    provider.onConnected = onConnected;

    await provider.start('ko');
    MockWebSocket.instances[0].open();

    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it('emits monotonic start/end timestamps for received transcripts', async () => {
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });
    const onResult = vi.fn();
    provider.onResult = onResult;

    const baseTime = Date.parse('2026-05-13T00:00:00.000Z');
    vi.setSystemTime(baseTime);
    await provider.start('ko');
    const ws = MockWebSocket.instances[0];
    ws.open();

    vi.setSystemTime(baseTime + 120);
    ws.onmessage?.({
      data: JSON.stringify({ text: '안녕하세요' }),
    } as MessageEvent);

    vi.setSystemTime(baseTime + 640);
    ws.onmessage?.({
      data: JSON.stringify({ text: '다음 발화' }),
    } as MessageEvent);

    expect(onResult).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ startMs: 0, endMs: 120 }),
    );
    expect(onResult).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ startMs: 120, endMs: 640 }),
    );
  });

  it('passes through partial result flag when provided', async () => {
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });
    const onResult = vi.fn();
    provider.onResult = onResult;

    const baseTime = Date.parse('2026-05-13T00:00:00.000Z');
    vi.setSystemTime(baseTime);
    await provider.start('ko');
    const ws = MockWebSocket.instances[0];
    ws.open();

    ws.onmessage?.({
      data: JSON.stringify({
        text: '임시',
        isFinal: false,
      }),
    } as MessageEvent);

    ws.onmessage?.({
      data: JSON.stringify({
        text: '완결',
        is_final: true,
      }),
    } as MessageEvent);

    expect(onResult).toHaveBeenNthCalledWith(1, expect.objectContaining({ text: '임시', isFinal: false }));
    expect(onResult).toHaveBeenNthCalledWith(2, expect.objectContaining({ text: '완결', isFinal: true }));
  });

  it('reconnects failed sockets and emits the canvas-stt fallback error after the retry budget is exhausted', async () => {
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });
    const onError = vi.fn();
    provider.onError = onError;

    await provider.start('ko');

    MockWebSocket.instances[0].close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();

    MockWebSocket.instances[1].close();
    await vi.advanceTimersByTimeAsync(2000);
    expect(MockWebSocket.instances).toHaveLength(3);
    expect(onError).not.toHaveBeenCalled();

    MockWebSocket.instances[2].close();

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'CANVAS_STT_WS_UNAVAILABLE' }));
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(closeAudioContext).toHaveBeenCalledTimes(1);
  });

  it('does not finish the audio pipeline after stop wins the microphone startup race', async () => {
    let resolveMic: (stream: MediaStream) => void;
    getUserMedia.mockReturnValueOnce(new Promise<MediaStream>((resolve) => {
      resolveMic = resolve;
    }));
    const provider = new CanvasSTTWebSocketProvider({ wsUrl: 'wss://test.example.com/ws/stt', chunkSeconds: 0 });

    const startPromise = provider.start('ko');
    provider.stop();

    resolveMic!({
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream);
    await startPromise;

    expect(addModule).not.toHaveBeenCalled();
    expect(MockWebSocket.instances).toHaveLength(0);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
