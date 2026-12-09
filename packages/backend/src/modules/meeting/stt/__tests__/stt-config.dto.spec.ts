import { SttConfigSchema } from '../dto/stt-config.dto';

describe('SttConfigSchema', () => {
  it('parses a valid config object', () => {
    const result = SttConfigSchema.parse({
      wsUrl: 'wss://canvas-stt.d-sket.dev/ws/stt',
      provider: 'canvas-stt-ws',
      fallbackProviders: ['whisper', 'webspeech'],
      chunkSeconds: 0,
    });
    expect(result.wsUrl).toBe('wss://canvas-stt.d-sket.dev/ws/stt');
    expect(result.provider).toBe('canvas-stt-ws');
    expect(result.fallbackProviders).toEqual(['whisper', 'webspeech']);
    expect(result.chunkSeconds).toBe(0);
    expect(result.restFallbackEnabled).toBe(true);
  });

  it('parses restFallbackEnabled boolean', () => {
    const result = SttConfigSchema.parse({
      wsUrl: 'wss://stt.example.com/ws/stt',
      provider: 'canvas-stt-ws',
      fallbackProviders: [],
      chunkSeconds: 0,
      restFallbackEnabled: false,
    });
    expect(result.restFallbackEnabled).toBe(false);
  });

  it('rejects non-WS URL for wsUrl', () => {
    expect(() =>
      SttConfigSchema.parse({
        wsUrl: 'http://example.com',
        provider: 'canvas-stt-ws',
        fallbackProviders: [],
        chunkSeconds: 0,
      }),
    ).toThrow();
  });

  it('rejects invalid provider', () => {
    expect(() =>
      SttConfigSchema.parse({
        wsUrl: 'wss://example.com/ws',
        provider: 'unknown',
        fallbackProviders: [],
        chunkSeconds: 0,
      }),
    ).toThrow();
  });

  it('rejects invalid entries inside fallbackProviders', () => {
    expect(() =>
      SttConfigSchema.parse({
        wsUrl: 'wss://example.com/ws',
        provider: 'canvas-stt-ws',
        fallbackProviders: ['not-a-provider'],
        chunkSeconds: 0,
      }),
    ).toThrow();
  });

  it('rejects chunkSeconds above 60', () => {
    expect(() =>
      SttConfigSchema.parse({
        wsUrl: 'wss://example.com/ws',
        provider: 'canvas-stt-ws',
        fallbackProviders: [],
        chunkSeconds: 61,
      }),
    ).toThrow();
  });
});
