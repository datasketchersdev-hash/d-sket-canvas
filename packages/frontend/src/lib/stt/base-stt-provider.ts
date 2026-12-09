/**
 * BaseSTTProvider — STT 프로바이더 공통 추상 클래스
 *
 * WhisperSTTProvider, CanvasSTTWebSocketProvider, WebSpeechProvider 가
 * 공유하는 중복 코드를 추출:
 *   - onResult / onError / onEnd 콜백 프로퍼티
 *   - isRunning 실행 상태 (Whisper + CanvasSTTWS)
 *   - stream 마이크 스트림 참조 (Whisper + CanvasSTTWS)
 *   - guardStart()      — isRunning + isSupported 이중 가드
 *   - acquireMicrophone() — getUserMedia + 에러 핸들링
 *   - releaseStream()   — 트랙 정지 + stream null 화
 *
 * 이슈: #841
 */

import type { STTProvider, STTResult } from './stt-provider.interface';

export abstract class BaseSTTProvider implements STTProvider {
  // ── 콜백 (3개 프로바이더 공통) ───────────────────────────────────────────
  onResult: ((result: STTResult) => void) | null = null;
  onError: ((error: Error) => void) | null = null;
  onEnd: (() => void) | null = null;
  onConnected: (() => void) | null = null;

  // ── 상태 (Whisper + CanvasSTTWS 공통) ────────────────────────────────────
  protected isRunning = false;
  protected stream: MediaStream | null = null;

  // ── 추상 메서드 / 프로퍼티 ───────────────────────────────────────────────
  abstract get isSupported(): boolean;
  get unsupportedReason(): string | undefined { return undefined; }
  abstract start(language: string): void | Promise<void>;
  abstract stop(): void;
  abstract pause(): void;
  abstract resume(): void;

  // ── 공유 헬퍼 ────────────────────────────────────────────────────────────

  /**
   * start() 진입 시 이중 가드:
   *   1. isRunning 중복 실행 방지
   *   2. isSupported 미지원 브라우저 → onError 발생
   *
   * @returns true이면 계속 진행, false이면 start()를 즉시 return해야 함
   */
  protected guardStart(): boolean {
    if (this.isRunning) return false;
    if (!this.isSupported) {
      this.onError?.(
        new Error(this.unsupportedReason ?? 'STT provider is not supported in this browser'),
      );
      return false;
    }
    return true;
  }

  /**
   * getUserMedia 획득 + 에러 핸들링 공통 래퍼.
   * 성공 시 this.stream에 저장하고 MediaStream을 반환.
   * 실패(권한 거부 등) 시 onError를 호출하고 null을 반환.
   *
   * @param audioConstraints MediaStreamConstraints['audio'] — 기본값 true(제약 없음)
   */
  protected async acquireMicrophone(
    audioConstraints: MediaStreamConstraints['audio'] = true,
  ): Promise<MediaStream | null> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      return this.stream;
    } catch (err) {
      const isBrowserError = typeof DOMException !== 'undefined' && err instanceof DOMException;
      this.onError?.(err instanceof Error || isBrowserError ? err : new Error('마이크 접근 권한이 필요합니다'));
      return null;
    }
  }

  /**
   * 마이크 스트림의 모든 트랙을 정지하고 stream 참조를 null로 초기화.
   */
  protected releaseStream(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
