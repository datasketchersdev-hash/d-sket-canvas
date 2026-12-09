/**
 * GoogleSTTProvider (#50)
 *
 * Google Cloud Speech-to-Text v1 with speaker diarization.
 * Uses recognize() (not streaming) for chunk-based transcription.
 *
 * Configuration:
 *   GOOGLE_APPLICATION_CREDENTIALS — path to service account JSON
 *   GOOGLE_STT_MAX_SPEAKERS — max speaker count (default: 6)
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STTProvider, STTResult } from '../interfaces/stt-provider.interface';

interface GoogleDuration {
  seconds?: string | number;
  nanos?: string | number;
}

interface GoogleWordInfo {
  word?: string;
  speakerTag?: number;
  startTime?: GoogleDuration | null;
  endTime?: GoogleDuration | null;
}

interface GoogleAlternative {
  transcript?: string;
  confidence?: number;
  words?: GoogleWordInfo[];
}

interface GoogleSpeechResult {
  alternatives?: GoogleAlternative[];
}

interface GoogleRecognizeResponse {
  results?: GoogleSpeechResult[];
}

interface GoogleRecognizeRequest {
  audio: { content: string };
  config: {
    encoding: 'WEBM_OPUS';
    sampleRateHertz: number;
    languageCode: string;
    enableAutomaticPunctuation: boolean;
    enableWordTimeOffsets: boolean;
    diarizationConfig: {
      enableSpeakerDiarization: boolean;
      minSpeakerCount: number;
      maxSpeakerCount: number;
    };
    model: string;
  };
}

interface GoogleSpeechClient {
  recognize(request: GoogleRecognizeRequest): Promise<[GoogleRecognizeResponse]>;
}

interface GoogleSpeechModule {
  SpeechClient: new (options: { keyFilename: string; apiEndpoint: string }) => GoogleSpeechClient;
}

@Injectable()
export class GoogleSTTProvider implements STTProvider {
  readonly name = 'google-stt';

  private readonly logger = new Logger(GoogleSTTProvider.name);
  private client: GoogleSpeechClient | null = null;
  private readonly maxSpeakers: number;
  private initialized = false;

  constructor(private readonly configService: ConfigService) {
    this.maxSpeakers = this.configService.get<number>('GOOGLE_STT_MAX_SPEAKERS', 6);

    const credPath = this.configService.get<string>('GOOGLE_STT_CREDENTIALS_FILE');
    const apiEndpoint = this.configService.get<string>('GOOGLE_STT_API_ENDPOINT')?.trim();
    if (credPath && apiEndpoint && /^[a-zA-Z0-9.-]+(?::[0-9]+)?$/.test(apiEndpoint)) {
      this.initClient(credPath, apiEndpoint);
    } else {
      this.logger.warn('GoogleSTTProvider not configured: explicit provider credentials or endpoint missing');
    }
  }

  private async initClient(keyFilename: string, apiEndpoint: string): Promise<void> {
    try {
      const { SpeechClient } =
        (await import('@google-cloud/speech')) as unknown as GoogleSpeechModule;
      this.client = new SpeechClient({ keyFilename, apiEndpoint });
      this.initialized = true;
      this.logger.log(`GoogleSTTProvider initialised (maxSpeakers=${this.maxSpeakers})`);
    } catch (err) {
      this.logger.error(`Failed to init Google Speech client: ${err}`);
    }
  }

  async transcribe(audioBuffer: Buffer, language = 'ko'): Promise<STTResult> {
    if (!this.client) {
      throw new Error('Google STT not configured');
    }

    const languageCode = this.toLanguageCode(language);

    const request = {
      audio: { content: audioBuffer.toString('base64') },
      config: {
        encoding: 'WEBM_OPUS' as const,
        sampleRateHertz: 48000,
        languageCode,
        enableAutomaticPunctuation: true,
        enableWordTimeOffsets: true,
        // #50: Speaker diarization
        diarizationConfig: {
          enableSpeakerDiarization: true,
          minSpeakerCount: 1,
          maxSpeakerCount: this.maxSpeakers,
        },
        model: 'latest_long',
      },
    };

    this.logger.debug(
      `[transcribe] sending ${audioBuffer.byteLength} bytes via Google STT (lang=${languageCode})`,
    );

    try {
      const [response] = await this.client.recognize(request);
      return this.parseResponse(response, language);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`[transcribe] Google STT error: ${msg}`);
      throw new Error(`GoogleSTTProvider transcribe failed: ${msg}`);
    }
  }

  async isAvailable(): Promise<boolean> {
    return this.initialized && this.client !== null;
  }

  // ========================================================================
  // Response parsing
  // ========================================================================

  private parseResponse(response: GoogleRecognizeResponse, language: string): STTResult {
    const results = response.results ?? [];
    if (results.length === 0) {
      return { text: '', segments: [], language, duration: 0 };
    }

    const segments: STTResult['segments'] = [];
    const speakerTags = new Set<number>();
    let fullText = '';

    for (const result of results) {
      const alt = result.alternatives?.[0];
      if (!alt) continue;

      fullText += (fullText ? ' ' : '') + (alt.transcript ?? '').trim();

      // Word-level diarization info is in the last result's words
      const words = alt.words ?? [];
      if (words.length > 0) {
        // Group consecutive words by speaker
        let currentSpeaker = words[0]?.speakerTag ?? 0;
        let segStart = this.toSeconds(words[0]?.startTime);
        let segEnd = this.toSeconds(words[0]?.endTime);
        let segText = words[0]?.word ?? '';

        for (let i = 1; i < words.length; i++) {
          const word = words[i];
          if (!word) continue;

          const speaker = word.speakerTag ?? 0;

          if (speaker === currentSpeaker) {
            segEnd = this.toSeconds(word.endTime);
            segText += ' ' + (word.word ?? '');
          } else {
            // Emit segment for previous speaker
            speakerTags.add(currentSpeaker);
            segments.push({
              start: segStart,
              end: segEnd,
              text: segText.trim(),
              confidence: alt.confidence ?? 0,
              speakerTag: currentSpeaker,
            });

            // Start new segment
            currentSpeaker = speaker;
            segStart = this.toSeconds(word.startTime);
            segEnd = this.toSeconds(word.endTime);
            segText = word.word ?? '';
          }
        }

        // Emit final segment
        speakerTags.add(currentSpeaker);
        segments.push({
          start: segStart,
          end: segEnd,
          text: segText.trim(),
          confidence: alt.confidence ?? 0,
          speakerTag: currentSpeaker,
        });
      } else {
        // No word-level info — single segment
        segments.push({
          start: 0,
          end: 0,
          text: (alt.transcript ?? '').trim(),
          confidence: alt.confidence ?? 0,
        });
      }
    }

    const lastSeg = segments[segments.length - 1];
    const duration = lastSeg ? lastSeg.end : 0;

    return {
      text: fullText.trim(),
      segments,
      language,
      duration,
      diarization: {
        speakerCount: speakerTags.size,
      },
    };
  }

  private toSeconds(timeObj: GoogleDuration | null | undefined): number {
    if (!timeObj) return 0;
    const seconds = parseInt(String(timeObj.seconds ?? '0'), 10);
    const nanos = parseInt(String(timeObj.nanos ?? '0'), 10);
    return seconds + nanos / 1e9;
  }

  private toLanguageCode(lang: string): string {
    const map: Record<string, string> = {
      ko: 'ko-KR',
      en: 'en-US',
      ja: 'ja-JP',
      zh: 'zh-CN',
    };
    return map[lang] ?? `${lang}-${lang.toUpperCase()}`;
  }
}
