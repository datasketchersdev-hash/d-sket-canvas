import { describe, it, expect } from 'vitest';
import { CanvasSTTWebSocketProvider } from '../canvas-stt-ws-provider';

describe('CanvasSTTWebSocketProvider', () => {
  it('accepts wsUrl via constructor and exposes it', () => {
    const provider = new CanvasSTTWebSocketProvider({
      wsUrl: 'wss://custom.example.com/ws/stt',
      chunkSeconds: 0,
    });
    expect(provider.getWsUrl()).toBe('wss://custom.example.com/ws/stt');
  });

  it('throws when wsUrl is missing', () => {
    expect(
      () =>
        new CanvasSTTWebSocketProvider({
          // @ts-expect-error — runtime guard
          wsUrl: undefined,
          chunkSeconds: 0,
        }),
    ).toThrow(/wsUrl is required/);
  });

  it('throws when wsUrl is empty string', () => {
    expect(
      () =>
        new CanvasSTTWebSocketProvider({
          wsUrl: '',
          chunkSeconds: 0,
        }),
    ).toThrow(/wsUrl is required/);
  });
});
