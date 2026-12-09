/**
 * CanvasSTTProvider (#197)
 *
 * STT provider backed by an operator-configured compatible STT server.
 * Implements the OpenAI-compatible /v1/audio/transcriptions endpoint.
 *
 * Supported languages: ko, en, ja, zh, de, fr, es, ru, pt (+ "auto" for detection)
 * Model: whisper-large-v3-turbo
 *
 * Configuration:
 *   CANVAS_STT_URL     — base URL (required)
 *   CANVAS_STT_API_KEY — optional API key; sent as "Authorization: Bearer <key>" when set
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint } from '../../config/operator-endpoint';
import axios, { AxiosInstance } from 'axios';
import * as FormData from 'form-data';
import { STTProvider, STTResult } from '../interfaces/stt-provider.interface';
import { AudioDecodeError } from '../interfaces/audio-decode.error';

/** OpenAI-compatible verbose_json transcription response */
interface OpenAITranscriptionResponse {
  text?: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    start?: number;
    end?: number;
    text?: string;
    avg_logprob?: number;
    confidence?: number;
  }>;
}

const MODEL = 'whisper-large-v3-turbo';

@Injectable()
export class CanvasSTTProvider implements STTProvider {
  readonly name = 'canvas-stt';

  private readonly logger = new Logger(CanvasSTTProvider.name);
  private readonly client: AxiosInstance | null;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = operatorEndpoint(this.configService.get<string>('CANVAS_STT_URL')) ?? '';
    this.apiKey = this.configService.get<string>('CANVAS_STT_API_KEY')?.trim() ?? '';
    const apiKey = this.apiKey;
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

  async transcribe(audioBuffer: Buffer, language = 'ko'): Promise<STTResult> {
    if (!this.client) throw new Error('Configure CANVAS_STT_URL before using Canvas STT.');
    const form = new FormData();
    form.append('file', audioBuffer, { filename: 'audio.webm', contentType: 'audio/webm' });
    form.append('model', MODEL);
    // 'auto' triggers language detection; otherwise pass BCP-47 code
    form.append('language', language === 'auto' ? 'auto' : language);
    form.append('response_format', 'verbose_json');

    const startTime = Date.now();
    this.logger.debug(
      `[stt][canvas-stt] transcribe start: bytes=${audioBuffer.byteLength} language=${language}`,
    );

    try {
      const response = await this.client.post<OpenAITranscriptionResponse>(
        '/v1/audio/transcriptions',
        form,
        { headers: form.getHeaders() },
      );
      this.logger.debug(`[stt][canvas-stt] transcribe done: durationMs=${Date.now() - startTime}`);
      return this.normalise(response.data, language);
    } catch (error) {
      // 422 = 서버가 오디오 디코딩 실패/거부 → 폴백 무의미
      if (axios.isAxiosError(error) && error.response?.status === 422) {
        const body = error.response.data as { error?: string; detail?: string } | undefined;
        const errType = body?.error ?? 'decode_failed';
        const detail = body?.detail ?? error.message;
        this.logger.warn(
          `[stt][canvas-stt] decode rejected: status=422 errType=${errType} detail=${detail}`,
        );
        throw new AudioDecodeError(`Audio decode rejected: ${errType}`, detail);
      }

      const message = axios.isAxiosError(error)
        ? `${error.response?.status ?? 'network'} — ${error.message}`
        : String(error);
      this.logger.error(
        `[stt][canvas-stt] transcribe error: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new Error(`CanvasSTTProvider transcribe failed: ${message}`);
    }
  }

  /**
   * Check availability via GET /v1/models.
   * Falls back to GET /health if /v1/models returns a non-2xx status.
   */
  async isAvailable(): Promise<boolean> {
    if (!this.client) return false;
    try {
      await this.client.get('/v1/models', { timeout: 5_000 });
      return true;
    } catch {
      try {
        await this.client.get('/health', { timeout: 5_000 });
        return true;
      } catch {
        this.logger.warn(`[stt][canvas-stt] not reachable: baseUrl=${this.baseUrl}`);
        return false;
      }
    }
  }

  // ============================================================================
  // Private helpers
  // ============================================================================

  private normalise(raw: OpenAITranscriptionResponse, requestedLanguage: string): STTResult {
    const segments = (raw.segments ?? []).map(seg => ({
      start: seg.start ?? 0,
      end: seg.end ?? 0,
      text: (seg.text ?? '').trim(),
      confidence: seg.confidence ?? this.logprobToConfidence(seg.avg_logprob),
    }));

    return {
      text: (raw.text ?? '').trim(),
      segments,
      language: raw.language ?? requestedLanguage,
      duration: raw.duration ?? 0,
    };
  }

  private logprobToConfidence(avgLogprob?: number): number {
    if (avgLogprob === undefined || avgLogprob === null) return 0;
    return Math.min(1, Math.max(0, Math.exp(avgLogprob)));
  }
}
