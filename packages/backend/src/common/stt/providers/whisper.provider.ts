/**
 * WhisperProvider
 *
 * STT provider backed by a self-hosted faster-whisper REST API.
 *
 * Expected API contract (faster-whisper-server or compatible):
 *   POST /transcribe  — multipart/form-data: audio (file), language (string)
 *     Response: { text, segments: [{start, end, text, confidence}], language, duration }
 *
 *   GET  /health      — 200 OK when ready
 *
 * Configuration:
 *   WHISPER_API_URL — base URL of the Whisper server (required)
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint } from '../../config/operator-endpoint';
import axios, { AxiosInstance } from 'axios';
import * as FormData from 'form-data';
import { STTProvider, STTResult } from '../interfaces/stt-provider.interface';

/** Shape of the raw response from faster-whisper-server */
interface WhisperTranscribeResponse {
  text?: string;
  segments?: Array<{
    start?: number;
    end?: number;
    text?: string;
    /** faster-whisper exposes avg_logprob; some forks expose confidence directly */
    confidence?: number;
    avg_logprob?: number;
  }>;
  language?: string;
  duration?: number;
}

@Injectable()
export class WhisperProvider implements STTProvider {
  readonly name = 'faster-whisper';

  private readonly logger = new Logger(WhisperProvider.name);
  private readonly client: AxiosInstance | null;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = operatorEndpoint(this.configService.get<string>('WHISPER_API_URL')) ?? '';
    const apiKey = this.configService.get<string>('WHISPER_API_KEY')?.trim();
    this.client = this.baseUrl ? axios.create({
      baseURL: this.baseUrl,
      timeout: 60_000,
      maxRedirects: 0,
      proxy: false,
      ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}),
    }) : null;
  }

  // ============================================================================
  // STTProvider implementation
  // ============================================================================

  /**
   * Send the audio buffer to the faster-whisper /transcribe endpoint and
   * return a normalised STTResult.
   *
   * @param audioBuffer - Raw audio bytes from Multer (WAV, WebM, MP3, …)
   * @param language    - BCP-47 language hint forwarded to Whisper
   */
  async transcribe(audioBuffer: Buffer, language = 'ko'): Promise<STTResult> {
    if (!this.client) throw new Error('Configure WHISPER_API_URL before using Whisper.');
    const form = new FormData();
    form.append('audio', audioBuffer, {
      filename: 'audio.webm',
      contentType: 'audio/webm',
    });
    form.append('language', language);

    const startTime = Date.now();
    this.logger.debug(
      `[stt][whisper] transcribe start: bytes=${audioBuffer.byteLength} language=${language}`,
    );

    try {
      const response = await this.client.post<WhisperTranscribeResponse>('/transcribe', form, {
        headers: form.getHeaders(),
      });
      this.logger.debug(`[stt][whisper] transcribe done: durationMs=${Date.now() - startTime}`);
      return this.normalise(response.data);
    } catch (error) {
      const message = axios.isAxiosError(error)
        ? `${error.response?.status ?? 'network'} — ${error.message}`
        : String(error);

      this.logger.error(
        `[stt][whisper] transcribe error: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new Error(`WhisperProvider transcribe failed: ${message}`);
    }
  }

  /**
   * Ping the /health endpoint to verify the Whisper server is reachable.
   */
  async isAvailable(): Promise<boolean> {
    if (!this.client) return false;
    try {
      await this.client.get('/health', { timeout: 5_000 });
      return true;
    } catch {
      this.logger.warn(`[stt][whisper] not reachable: ${this.baseUrl}/health`);
      return false;
    }
  }

  // ============================================================================
  // Private helpers
  // ============================================================================

  /**
   * Convert the raw faster-whisper response into a normalised STTResult.
   * Handles both `confidence` and `avg_logprob` fields across server variants.
   */
  private normalise(raw: WhisperTranscribeResponse): STTResult {
    const segments = (raw.segments ?? []).map(seg => ({
      start: seg.start ?? 0,
      end: seg.end ?? 0,
      text: (seg.text ?? '').trim(),
      // faster-whisper-server exposes avg_logprob (range -∞..0); convert to [0,1]
      confidence: seg.confidence ?? this.logprobToConfidence(seg.avg_logprob),
    }));

    return {
      text: (raw.text ?? '').trim(),
      segments,
      language: raw.language ?? 'ko',
      duration: raw.duration ?? 0,
    };
  }

  /**
   * Map avg_logprob (negative float, closer to 0 is better) to a [0, 1] confidence.
   * Uses a clamped exponential: conf = exp(logprob), clamped to [0, 1].
   */
  private logprobToConfidence(avgLogprob?: number): number {
    if (avgLogprob === undefined || avgLogprob === null) return 0;
    return Math.min(1, Math.max(0, Math.exp(avgLogprob)));
  }
}
