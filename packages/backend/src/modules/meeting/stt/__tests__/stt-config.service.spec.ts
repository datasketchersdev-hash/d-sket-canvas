import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SttConfigService } from '../stt-config.service';

const service = (settings: Record<string, string> = {}) => new SttConfigService(new ConfigService(settings));

describe('STT client endpoint policy', () => {
  it('reports clear unavailability if no operator provider is configured', () => {
    expect(() => service().getConfig()).toThrow(ServiceUnavailableException);
  });

  it('fails closed if the operator supplies an embedded credential URL', () => {
    expect(() => service({
      STT_BACKEND_PROVIDER: 'faster-whisper', WHISPER_API_URL: 'https://fake:fixture@stt.example.invalid',
    }).getConfig()).toThrow(ServiceUnavailableException);
  });

  it('does not disclose operator endpoints or enable browser/network vendor fallback', () => {
    expect(service({
      STT_BACKEND_PROVIDER: 'faster-whisper',
      WHISPER_API_URL: 'http://stt.example.invalid',
      STT_WS_URL_PUBLIC: 'wss://unused.example.invalid',
      STT_PROVIDER_FALLBACKS: 'canvas-stt-ws,webspeech',
    }).getConfig()).toEqual({
      wsUrl: '', provider: 'whisper', fallbackProviders: [], chunkSeconds: 0, restFallbackEnabled: false,
    });
  });

  it('preserves configured same-app REST transport and beta metering', () => {
    expect(service({
      STT_BACKEND_PROVIDER: 'faster-whisper', WHISPER_API_URL: 'http://stt.example.invalid',
      STT_REST_FALLBACK_ENABLED: 'true', BETA_ACCESS_ENABLED: 'true', STT_CHUNK_SECONDS: '5',
    }).getConfig()).toMatchObject({ restFallbackEnabled: true, meteredAudio: true, chunkSeconds: 5 });
  });
});
