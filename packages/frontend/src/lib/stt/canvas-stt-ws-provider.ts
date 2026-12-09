/**
 * CanvasSTTWebSocketProvider
 *
 * Real-time STT using the canvas-stt.d-sket.dev WebSocket service.
 *
 * Protocol (derived from server source at wss://canvas-stt.d-sket.dev/ws/stt):
 *   Send  → Float32 PCM binary frames (16 kHz, mono, 4096-sample chunks)
 *   Recv  → JSON  { text?: string; language?: string }  (transcript chunk)
 *                 { error?: string }                     (server-side error)
 *
 * Audio pipeline (GitLab #1311 Phase-D4-B1 — AudioWorklet 마이그레이션):
 *   getUserMedia → MediaStreamSource → AudioWorkletNode('pcm-recorder')
 *                    │
 *                    └─ port.onmessage → ws.send(Float32 ArrayBuffer)
 *   Worklet module: ./pcm-recorder-worklet.js (audio worklet thread)
 *
 * Fallback behaviour:
 *   After MAX_WS_FAILURES consecutive connection failures the provider emits
 *   onError('CANVAS_STT_WS_UNAVAILABLE') and tears itself down so that
 *   useMeetingSession can switch to WhisperSTTProvider (REST fallback).
 *
 * Configuration is injected via constructor (CanvasSTTWebSocketProviderOptions).
 */

import type { STTResult } from './stt-provider.interface';
import { BaseSTTProvider } from './base-stt-provider';
import { createLogger } from '@/lib/logger';

const logger = createLogger('CanvasSTTWS');

export interface CanvasSTTWebSocketProviderOptions {
  wsUrl: string;
  chunkSeconds: number;
}

const SAMPLE_RATE = 16_000;
const PCM_CHUNK_SAMPLES = 4096;
const MAX_WS_FAILURES = 3;
const BASE_RECONNECT_MS = 1_000;
const MAX_RECONNECT_MS = 16_000;

// Vite는 new URL(..., import.meta.url) 패턴을 정적으로 감지해
// worklet 파일을 별도 chunk로 emit하고 적절한 public URL을 반환한다 (dev/build 모두 동작).
const PCM_WORKLET_URL = new URL('./pcm-recorder-worklet.js', import.meta.url).href;

export class CanvasSTTWebSocketProvider extends BaseSTTProvider {
  private readonly wsUrl: string;
  private readonly wsChunkSeconds: number;

  constructor(options: CanvasSTTWebSocketProviderOptions) {
    super();
    if (!options.wsUrl) {
      throw new Error('CanvasSTTWebSocketProvider: wsUrl is required');
    }
    this.wsUrl = options.wsUrl;
    this.wsChunkSeconds = options.chunkSeconds;
  }

  getWsUrl(): string {
    return this.wsUrl;
  }

  private ws: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;

  private sessionStartMs = 0;
  private lastTranscriptEndMs = 0;

  // Reconnect bookkeeping
  private consecutiveWsFailures = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  // ---- STTProvider interface ----

  get isSupported(): boolean {
    return (
      typeof WebSocket !== 'undefined' &&
      typeof AudioContext !== 'undefined' &&
      typeof AudioWorkletNode !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    );
  }

  get unsupportedReason(): string | undefined {
    if (typeof WebSocket === 'undefined') return 'WebSocket이 지원되지 않는 브라우저입니다.';
    if (typeof AudioContext === 'undefined') return 'AudioContext가 지원되지 않는 브라우저입니다.';
    if (typeof AudioWorkletNode === 'undefined') return 'AudioWorklet이 지원되지 않는 브라우저입니다.';
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      return '마이크 접근 API가 지원되지 않습니다.';
    }
    return undefined;
  }

  // ---- Lifecycle ----

  async start(language: string): Promise<void> {
    // BaseSTTProvider: isRunning 중복 방지 + isSupported 가드
    if (!this.guardStart()) return;

    // language is auto-detected by the server; stored here for future API-key auth header
    void language;
    this.isRunning = true;
    this.sessionStartMs = Date.now();
    this.lastTranscriptEndMs = 0;
    this.consecutiveWsFailures = 0;
    this.reconnectAttempt = 0;

    // BaseSTTProvider: getUserMedia 획득 + 에러 핸들링
    const mic = await this.acquireMicrophone({
      sampleRate: SAMPLE_RATE,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    });
    if (!mic) {
      this.isRunning = false;
      return;
    }
    if (!this.isRunning) {
      this.releaseStream();
      return;
    }

    try {
      await this.setupAudioPipeline();
    } catch (err) {
      logger.error('AudioWorklet 초기화 실패:', err);
      this.isRunning = false;
      this.teardownAudioPipeline();
      this.onError?.(err instanceof Error ? err : new Error('AUDIO_WORKLET_INIT_FAILED'));
      return;
    }
    if (!this.isRunning) {
      this.teardownAudioPipeline();
      return;
    }
    this.connectWebSocket();
  }

  stop(): void {
    this.isRunning = false;

    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.teardownAudioPipeline();

    if (this.ws) {
      this.ws.onclose = null; // prevent reconnect trigger
      this.ws.close();
      this.ws = null;
    }

    this.onEnd?.();
  }

  pause(): void {
    // sourceNode → workletNode 연결 해제 → worklet의 process()가 호출은 되지만
    // input 채널이 비어 PCM이 ws로 전송되지 않는다.
    if (this.sourceNode && this.workletNode) {
      try { this.sourceNode.disconnect(this.workletNode); } catch { /* ignore */ }
    }
  }

  resume(): void {
    if (this.sourceNode && this.workletNode) {
      try { this.sourceNode.connect(this.workletNode); } catch { /* ignore */ }
    }
  }

  // ---- Private helpers ----

  private async setupAudioPipeline(): Promise<void> {
    if (!this.stream) return;

    this.audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });

    // AudioContext 인스턴스마다 worklet 모듈을 등록해야 한다 (close() 후 새로 만들면 재등록 필수).
    await this.audioContext.audioWorklet.addModule(PCM_WORKLET_URL);

    this.sourceNode = this.audioContext.createMediaStreamSource(this.stream);

    this.workletNode = new AudioWorkletNode(this.audioContext, 'pcm-recorder', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      processorOptions: { bufferSize: PCM_CHUNK_SAMPLES },
    });

    this.workletNode.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (!this.isRunning || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.ws.send(e.data);
    };

    this.sourceNode.connect(this.workletNode);

    // Worklet을 활성 상태로 유지하기 위해 destination에 연결한다.
    // 마이크 echo 방지를 위해 gain=0 노드를 경유 (#825).
    const silentDest = this.audioContext.createGain();
    silentDest.gain.value = 0;
    silentDest.connect(this.audioContext.destination);
    this.workletNode.connect(silentDest);
  }

  private teardownAudioPipeline(): void {
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try { this.workletNode.disconnect(); } catch { /* ignore */ }
      try { this.workletNode.port.close(); } catch { /* ignore */ }
      this.workletNode = null;
    }
    if (this.sourceNode) {
      try { this.sourceNode.disconnect(); } catch { /* ignore */ }
      this.sourceNode = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => { /* ignore */ });
      this.audioContext = null;
    }
    // BaseSTTProvider: 트랙 정지 + stream null화
    this.releaseStream();
  }

  private connectWebSocket(): void {
    if (!this.isRunning) return;

    try {
      const url = new URL(this.wsUrl);
      if (Number.isFinite(this.wsChunkSeconds) && this.wsChunkSeconds > 0) {
        url.searchParams.set('chunk_seconds', String(this.wsChunkSeconds));
      }
      this.ws = new WebSocket(url.toString());
      this.ws.binaryType = 'arraybuffer';
    } catch (err) {
      logger.error('WebSocket constructor failed:', err);
      this.handleWsFailure();
      return;
    }

    this.ws.onopen = () => {
      logger.info(`connected (attempt ${this.reconnectAttempt})`);
      this.consecutiveWsFailures = 0;
      this.reconnectAttempt = 0;
      this.onConnected?.();
    };

    this.ws.onmessage = (event: MessageEvent) => {
      let data: {
        speakerId?: unknown;
        speakerName?: unknown;
        text?: string;
        language?: string;
        isFinal?: boolean;
        is_final?: boolean;
        final?: boolean;
        error?: string;
      };
      try {
        data = JSON.parse(event.data as string) as typeof data;
      } catch {
        logger.warn('unparseable message:', event.data);
        return;
      }

      if (data.error) {
        logger.warn('server error:', data.error);
        return;
      }

      const text = data.text?.trim();
      if (!text) return;

      const endMs = Date.now() - this.sessionStartMs;
      const startMs = Math.max(this.lastTranscriptEndMs, 0);
      const normalizedEndMs = Math.max(startMs, endMs);

      this.lastTranscriptEndMs = normalizedEndMs;

      const isFinal =
        typeof data.isFinal === 'boolean'
          ? data.isFinal
          : typeof data.is_final === 'boolean'
            ? data.is_final
            : typeof data.final === 'boolean'
              ? data.final
              : true;

      this.onResult?.({
        ...(typeof data.speakerId === 'string' ? { speakerId: data.speakerId.slice(0, 255) } : {}),
        ...(typeof data.speakerName === 'string' ? { speakerName: data.speakerName.slice(0, 100) } : {}),
        text,
        isFinal,
        confidence: 0.9,
        startMs,
        endMs: normalizedEndMs,
      } satisfies STTResult);
    };

    this.ws.onerror = () => {
      // onerror is always followed by onclose — handle failure there
      logger.warn('WebSocket error');
    };

    this.ws.onclose = () => {
      this.ws = null;
      if (!this.isRunning) return;
      logger.info('WebSocket closed — scheduling reconnect');
      this.handleWsFailure();
    };
  }

  private handleWsFailure(): void {
    this.consecutiveWsFailures++;

    if (this.consecutiveWsFailures >= MAX_WS_FAILURES) {
      logger.error(`${this.consecutiveWsFailures} consecutive failures — signalling fallback`);
      this.isRunning = false;
      this.teardownAudioPipeline();
      this.onError?.(new Error('CANVAS_STT_WS_UNAVAILABLE'));
      return;
    }

    // Exponential back-off: 1 s → 2 s → 4 s … capped at MAX_RECONNECT_MS
    const delay = Math.min(BASE_RECONNECT_MS * 2 ** this.reconnectAttempt, MAX_RECONNECT_MS);
    this.reconnectAttempt++;
    logger.info(`reconnecting in ${delay} ms (attempt ${this.reconnectAttempt})`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.isRunning) this.connectWebSocket();
    }, delay);
  }
}
