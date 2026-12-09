import { vi, describe, it, expect, beforeEach } from 'vitest';
import { fetchSttConfig, SttConfigSchema } from '../stt-config';
import { api } from '../client';

vi.mock('../client', () => ({
  api: { get: vi.fn() },
}));

const mockedGet = api.get as unknown as ReturnType<typeof vi.fn>;

describe('fetchSttConfig', () => {
  beforeEach(() => mockedGet.mockReset());

  it('calls GET /stt/config and returns parsed config', async () => {
    mockedGet.mockResolvedValueOnce({
      wsUrl: '',
      provider: 'whisper',
      fallbackProviders: [],
      chunkSeconds: 5,
      restFallbackEnabled: true,
    });

    const result = await fetchSttConfig();
    expect(mockedGet).toHaveBeenCalledWith('/stt/config');
    expect(result.wsUrl).toBe('');
    expect(result.provider).toBe('whisper');
    expect(result.fallbackProviders).toEqual([]);
    expect(result.chunkSeconds).toBe(5);
    expect(result.restFallbackEnabled).toBe(true);
  });

  it('throws on invalid response shape', async () => {
    mockedGet.mockResolvedValueOnce({
      wsUrl: '',
      provider: 'whisper',
      fallbackProviders: [],
      chunkSeconds: -1,
      restFallbackEnabled: true,
    });
    await expect(fetchSttConfig()).rejects.toThrow();
  });

  it('throws when provider is unknown', async () => {
    mockedGet.mockResolvedValueOnce({
      wsUrl: '',
      provider: 'unknown',
      fallbackProviders: [],
      chunkSeconds: 0,
      restFallbackEnabled: true,
    });
    await expect(fetchSttConfig()).rejects.toThrow();
  });

  it('rejects an external browser transcription URL', async () => {
    mockedGet.mockResolvedValueOnce({
      wsUrl: 'wss://stt.example.com/ws/stt',
      provider: 'whisper',
      fallbackProviders: [],
      chunkSeconds: 5,
      restFallbackEnabled: true,
    });

    await expect(fetchSttConfig()).rejects.toThrow();
  });
});

describe('SttConfigSchema', () => {
  it('exports the schema for downstream consumers', () => {
    expect(SttConfigSchema).toBeDefined();
  });
});
