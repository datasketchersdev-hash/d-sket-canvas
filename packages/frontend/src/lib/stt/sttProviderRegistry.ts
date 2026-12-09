/**
 * STT Provider Registry
 *
 * Providers are constructed with runtime config injected by the caller
 * (typically useMeetingSession, after useSttConfig resolves).
 *
 * The registry caches per (type, configFingerprint) so that re-renders
 * don't recreate providers, but a config URL change (rare) replaces the
 * instance cleanly.
 */

import type { STTProvider } from './stt-provider.interface';
import { WebSpeechProvider } from './web-speech-provider';
import { WhisperSTTProvider } from './whisper-provider';
import { BackendMeetingAudioStreamProvider } from './backend-meeting-audio-stream-provider';
import { CanvasSTTWebSocketProvider } from './canvas-stt-ws-provider';
import type { SttConfig } from '@/lib/api/stt-config';

export type STTProviderType =
  | 'backend-meeting-audio-stream'
  | 'canvas-stt-ws'
  | 'whisper'
  | 'webspeech';

interface CacheEntry {
  fingerprint: string;
  provider: STTProvider;
}

const cache = new Map<STTProviderType, CacheEntry>();

function fingerprintConfig(config: SttConfig): string {
  return `${config.wsUrl}|${config.chunkSeconds}`;
}

function createProvider(type: STTProviderType, config: SttConfig): STTProvider {
  switch (type) {
    case 'backend-meeting-audio-stream':
      return new BackendMeetingAudioStreamProvider(config.chunkSeconds);
    case 'canvas-stt-ws':
      return new CanvasSTTWebSocketProvider({
        wsUrl: config.wsUrl,
        chunkSeconds: config.chunkSeconds,
      });
    case 'whisper':
      return new WhisperSTTProvider(5);
    case 'webspeech':
      return new WebSpeechProvider();
  }
}

function clearProviderHandlers(provider: STTProvider): void {
  provider.stop();
  provider.onResult = null;
  provider.onError = null;
  provider.onEnd = null;
  provider.onConnected = null;
}

/** Singleton instance per (type, config) — lazy-init, recreated on config change. */
export function getProvider(type: STTProviderType, config: SttConfig): STTProvider {
  const fp = fingerprintConfig(config);
  const entry = cache.get(type);
  if (entry && entry.fingerprint === fp) {
    return entry.provider;
  }
  if (entry) {
    clearProviderHandlers(entry.provider);
  }
  const provider = createProvider(type, config);
  cache.set(type, { fingerprint: fp, provider });
  return provider;
}

/**
 * Stop and replace the cached instance — call at meeting start to clear
 * leftover state from a previous session.
 */
export function resetProvider(type: STTProviderType, config: SttConfig): STTProvider {
  const entry = cache.get(type);
  if (entry) {
    clearProviderHandlers(entry.provider);
  }
  const provider = createProvider(type, config);
  cache.set(type, { fingerprint: fingerprintConfig(config), provider });
  return provider;
}

/** Keep audio on the application server. REST is an optional transport only. */
export function getBestProviderType(config: SttConfig): STTProviderType {
  if (getProvider('backend-meeting-audio-stream', config).isSupported) return 'backend-meeting-audio-stream';
  return config.restFallbackEnabled ? 'whisper' : 'backend-meeting-audio-stream';
}

export function destroyAll(): void {
  for (const [, entry] of cache) {
    clearProviderHandlers(entry.provider);
  }
  cache.clear();
}
