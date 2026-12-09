/**
 * STT (Speech-to-Text) Provider Interface
 * Defines the contract for all STT provider implementations
 */

export interface STTResult {
  speakerId?: string;
  speakerName?: string;
  text: string;
  isFinal: boolean;
  confidence: number;
  startMs: number;
  endMs: number;
}

export interface STTProvider {
  readonly isSupported: boolean;
  /** Human-readable reason when isSupported is false. */
  readonly unsupportedReason?: string;
  start(language: string): void;
  stop(): void;
  /** Wait for the final recording and already submitted uploads to be acknowledged. */
  stopAndFlush?(): Promise<void>;
  setRecordingSpeaker?(name: string): void;
  readonly canAssignSpeaker?: boolean;
  pause(): void;
  resume(): void;
  onResult: ((result: STTResult) => void) | null;
  onError: ((error: Error) => void) | null;
  onEnd: (() => void) | null;
  /** Connected callback for transport/engine bootstrap (WS open, recorder started, etc.) */
  onConnected: (() => void) | null;
}
