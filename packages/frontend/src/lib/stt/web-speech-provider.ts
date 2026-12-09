/**
 * WebSpeech STT Provider
 * Chrome Web Speech API wrapper implementing STTProvider interface
 */

import type { STTResult } from './stt-provider.interface';
import { BaseSTTProvider } from './base-stt-provider';

// Language code mapping
const LANG_MAP: Record<string, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
  zh: 'zh-CN',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
};

// Browser SpeechRecognition API type declarations
interface SpeechRecognitionResult {
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  readonly isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  const w = window as unknown as Record<string, unknown>;
  return (w['SpeechRecognition'] as SpeechRecognitionConstructor | undefined) ??
    (w['webkitSpeechRecognition'] as SpeechRecognitionConstructor | undefined) ??
    null;
}

/**
 * Detect iOS Safari: the Web Speech API is present on iOS via webkitSpeechRecognition
 * but it does not function reliably (microphone permission errors, no continuous mode).
 * We treat iOS Safari as unsupported to surface a clear error to the user.
 */
function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) && !(window as unknown as Record<string, unknown>)['MSStream'];
  const isSafari = /^((?!chrome|android).)*safari/i.test(ua);
  return isIos && isSafari;
}

export class WebSpeechProvider extends BaseSTTProvider {
  private recognition: SpeechRecognitionInstance | null = null;
  private currentLanguage = 'en-US';
  private explicitlyStopped = false;
  private paused = false;
  private sessionStartMs = 0;

  // #822: Backoff state to prevent infinite restart loops
  private static readonly MAX_RESTARTS = 15;
  private static readonly BASE_DELAY_MS = 200;
  private static readonly MAX_DELAY_MS = 5_000;
  private consecutiveRestarts = 0;
  // #655: track the restart setTimeout so stop() can cancel it
  private restartTimeoutId: ReturnType<typeof setTimeout> | null = null;

  get isSupported(): boolean {
    if (isIosSafari()) return false;
    return getSpeechRecognition() !== null;
  }

  get unsupportedReason(): string | undefined {
    if (isIosSafari()) {
      return '이 브라우저에서 음성 인식이 지원되지 않습니다. Chrome 브라우저를 사용해주세요.';
    }
    if (getSpeechRecognition() === null) {
      return '이 브라우저에서 음성 인식이 지원되지 않습니다. Chrome 브라우저를 사용해주세요.';
    }
    return undefined;
  }

  start(language: string): void {
    // BaseSTTProvider: isSupported 가드 (WebSpeech는 isRunning 미사용)
    if (!this.guardStart()) return;

    this.currentLanguage = LANG_MAP[language] ?? language;
    this.explicitlyStopped = false;
    this.paused = false;
    this.sessionStartMs = Date.now();
    this.consecutiveRestarts = 0;

    this._createAndStart();
  }

  stop(): void {
    this.explicitlyStopped = true;
    this.paused = false;
    // #655: cancel any pending restart timeout
    if (this.restartTimeoutId !== null) {
      clearTimeout(this.restartTimeoutId);
      this.restartTimeoutId = null;
    }
    this.recognition?.stop();
    this.recognition = null;
  }

  pause(): void {
    if (!this.paused && this.recognition) {
      this.paused = true;
      this.recognition.stop();
    }
  }

  resume(): void {
    if (this.paused && !this.explicitlyStopped) {
      this.paused = false;
      this._createAndStart();
    }
  }

  private _createAndStart(): void {
    const SpeechRecognition = getSpeechRecognition();
    if (!SpeechRecognition) return;

    // Clean up any existing instance
    if (this.recognition) {
      this.recognition.onend = null;
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.abort();
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.currentLanguage;
    rec.maxAlternatives = 1;

    rec.onerror = (event: SpeechRecognitionErrorEvent) => {
      // 'no-speech' and 'aborted' are non-fatal — ignore them when paused/stopped
      if (event.error === 'aborted' || this.explicitlyStopped || this.paused) {
        return;
      }
      if (event.error === 'no-speech') {
        // Non-fatal: auto-restart will handle it via onend
        return;
      }
      this.onError?.(new Error(`Speech recognition error: ${event.error} — ${event.message}`));
    };

    rec.onresult = (event: SpeechRecognitionEvent) => {
      // Reset restart counter on successful result
      this.consecutiveRestarts = 0;
      const now = Date.now();

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        const alternative = result[0];
        if (!alternative) continue;

        const sttResult: STTResult = {
          text: alternative.transcript,
          isFinal: result.isFinal,
          confidence: alternative.confidence ?? (result.isFinal ? 0.9 : 0.5),
          startMs: this.sessionStartMs,
          endMs: now,
        };

        this.onResult?.(sttResult);
      }
    };

    rec.onstart = () => {
      this.onConnected?.();
    };

    rec.onend = () => {
      // Auto-restart unless explicitly stopped or paused
      if (!this.explicitlyStopped && !this.paused) {
        this.consecutiveRestarts++;

        // #822: Give up after MAX_RESTARTS to prevent infinite loops
        if (this.consecutiveRestarts > WebSpeechProvider.MAX_RESTARTS) {
          this.onError?.(new Error('WebSpeech auto-restart limit reached'));
          this.onEnd?.();
          return;
        }

        // Exponential backoff: 200ms → 400ms → 800ms … capped at 5s
        const delay = Math.min(
          WebSpeechProvider.BASE_DELAY_MS * 2 ** (this.consecutiveRestarts - 1),
          WebSpeechProvider.MAX_DELAY_MS,
        );
        // #655: store timeout id so stop() can cancel it
        this.restartTimeoutId = setTimeout(() => {
          this.restartTimeoutId = null;
          if (!this.explicitlyStopped && !this.paused) {
            this._createAndStart();
          }
        }, delay);
      } else {
        this.onEnd?.();
      }
    };

    this.recognition = rec;

    try {
      rec.start();
    } catch (err) {
      this.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }
}
