import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { STTProvider } from './interfaces/stt-provider.interface';
import type { STTResult } from './interfaces/stt-provider.interface';
import { CanvasSTTProvider } from './providers/canvas-stt.provider';
import { WhisperProvider } from './providers/whisper.provider';
import { OpenAIWhisperProvider } from './providers/openai-whisper.provider';
import { configuredSttProvider } from './stt-policy';

export interface STTTranscribeResult extends STTResult {
  provider: string;
}

@Injectable()
export class STTService {
  constructor(
    private readonly canvasStt: CanvasSTTProvider,
    private readonly whisper: WhisperProvider,
    private readonly openaiWhisper: OpenAIWhisperProvider,
    private readonly config: ConfigService,
  ) {}

  async transcribe(audioBuffer: Buffer, language?: string): Promise<STTTranscribeResult> {
    const provider = this.requireProvider();
    return { ...await provider.transcribe(audioBuffer, language), provider: provider.name };
  }

  async transcribeWith(providerName: string, audioBuffer: Buffer, language?: string): Promise<STTResult> {
    const provider = this.requireProvider();
    if (providerName !== provider.name && !(provider.name === 'faster-whisper' && providerName === 'whisper')) {
      throw new ServiceUnavailableException('Requested STT provider has not been selected by the operator');
    }
    return provider.transcribe(audioBuffer, language);
  }

  transcribeWithHint(_hint: string | undefined, audioBuffer: Buffer, language?: string): Promise<STTTranscribeResult> {
    // Browser hints may describe transport but cannot choose an outbound service.
    return this.transcribe(audioBuffer, language);
  }

  async healthCheck(): Promise<Record<string, boolean>> {
    const selected = this.selectedProvider();
    if (!selected) return {};
    try { return { [selected.name]: await selected.isAvailable() }; }
    catch { return { [selected.name]: false }; }
  }

  private requireProvider(): STTProvider {
    const selected = this.selectedProvider();
    if (!selected) throw new ServiceUnavailableException('Configure STT_BACKEND_PROVIDER and its endpoint/credentials');
    return selected;
  }

  private selectedProvider(): STTProvider | undefined {
    switch (configuredSttProvider(this.config)) {
      case 'canvas-stt': return this.canvasStt;
      case 'faster-whisper': return this.whisper;
      case 'openai-whisper': return this.openaiWhisper;
      default: return undefined;
    }
  }
}
