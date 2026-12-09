/**
 * STTResult
 *
 * Normalised output from any STT (Speech-to-Text) provider.
 */
export interface STTResult {
  /** Full concatenated transcript text */
  text: string;

  /** Time-aligned segments with per-segment confidence scores */
  segments: Array<{
    start: number;
    end: number;
    text: string;
    confidence: number;
    /** #50: Speaker tag from diarization (e.g., 1, 2, 3) */
    speakerTag?: number | undefined;
  }>;

  /** Detected or requested language (BCP-47 tag, e.g. "ko", "en") */
  language: string;

  /** Total audio duration in seconds */
  duration: number;

  /** #50: Speaker diarization metadata */
  diarization?:
    | {
        speakerCount: number;
        /** Map of speakerTag → assigned name (if available) */
        speakerNames?: Record<number, string> | undefined;
      }
    | undefined;
}

/**
 * STTProvider
 *
 * Abstraction over self-hosted or cloud Speech-to-Text backends.
 * Implement this interface to add a new provider (Whisper, Google STT, etc.).
 */
export interface STTProvider {
  /** Human-readable provider identifier (used for logging) */
  readonly name: string;

  /**
   * Transcribe an audio buffer and return a normalised STTResult.
   *
   * @param audioBuffer - Raw audio bytes (WAV, WebM, MP3, etc.)
   * @param language    - Optional BCP-47 language hint (e.g. "ko", "en")
   */
  transcribe(audioBuffer: Buffer, language?: string): Promise<STTResult>;

  /**
   * Check whether the provider is reachable and ready.
   * Used for health-check and graceful degradation.
   */
  isAvailable(): Promise<boolean>;
}
