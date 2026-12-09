/** OpenAI-compatible transcription at an explicit operator endpoint. */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint } from '../../config/operator-endpoint';
import axios, { AxiosInstance } from 'axios';
import * as FormData from 'form-data';
import { STTProvider, STTResult } from '../interfaces/stt-provider.interface';

interface OpenAITranscriptionResponse {
  text: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
    avg_logprob?: number;
  }>;
}

@Injectable()
export class OpenAIWhisperProvider implements STTProvider {
  readonly name = 'openai-whisper';

  private readonly logger = new Logger(OpenAIWhisperProvider.name);
  private readonly client: AxiosInstance | null = null;
  private readonly model: string;

  constructor(private readonly configService: ConfigService) {
    const baseURL = operatorEndpoint(this.configService.get<string>('STT_WHISPER_BASE_URL'));
    const apiKey = this.configService.get<string>('STT_WHISPER_API_KEY')?.trim();
    this.model = this.configService.get<string>('OPENAI_WHISPER_MODEL', 'whisper-1');

    if (baseURL && apiKey) {
      this.client = axios.create({
        baseURL,
        timeout: 30_000,
        maxRedirects: 0,
        proxy: false,
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      this.logger.log(`[stt][openai-whisper] configured`);
    } else {
      this.logger.warn('[stt][openai-whisper] not configured: explicit endpoint or provider key missing');
    }
  }

  async transcribe(audioBuffer: Buffer, language = 'ko'): Promise<STTResult> {
    if (!this.client) {
      throw new Error('OpenAI Whisper not configured: API key missing for selected endpoint');
    }

    const form = new FormData();
    form.append('file', audioBuffer, { filename: 'audio.webm', contentType: 'audio/webm' });
    form.append('model', this.model);
    form.append('language', language);
    form.append('response_format', 'verbose_json');

    const startTime = Date.now();
    this.logger.debug(
      `[stt][openai-whisper] transcribe start: bytes=${audioBuffer.byteLength} model=${this.model}`,
    );

    try {
      const response = await this.client.post<OpenAITranscriptionResponse>(
        '/audio/transcriptions',
        form,
        { headers: form.getHeaders() },
      );
      this.logger.debug(
        `[stt][openai-whisper] transcribe done: durationMs=${Date.now() - startTime}`,
      );

      const data = response.data;
      return {
        text: (data.text ?? '').trim(),
        segments: (data.segments ?? []).map(seg => ({
          start: seg.start,
          end: seg.end,
          text: seg.text.trim(),
          confidence: seg.avg_logprob !== undefined ? Math.min(1, Math.exp(seg.avg_logprob)) : 0.9,
        })),
        language: data.language ?? language,
        duration: data.duration ?? 0,
      };
    } catch (error) {
      const message = axios.isAxiosError(error)
        ? `${error.response?.status ?? 'network'} — ${error.message}`
        : String(error);
      this.logger.error(
        `[stt][openai-whisper] transcribe error: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new Error(`OpenAIWhisperProvider transcribe failed: ${message}`);
    }
  }

  async isAvailable(): Promise<boolean> {
    return this.client !== null;
  }
}
