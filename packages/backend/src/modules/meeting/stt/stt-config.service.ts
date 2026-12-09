import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { configuredSttProvider } from '../../../common/stt/stt-policy';
import { SttConfigSchema } from './dto/stt-config.dto';

type SttConfig = z.infer<typeof SttConfigSchema>;

@Injectable()
export class SttConfigService {
  constructor(private readonly config: ConfigService) {}

  getConfig(): SttConfig {
    if (!configuredSttProvider(this.config)) {
      throw new ServiceUnavailableException('Configure STT_BACKEND_PROVIDER and its endpoint/credentials');
    }
    return SttConfigSchema.parse({
      wsUrl: '',
      provider: 'whisper',
      fallbackProviders: [],
      chunkSeconds: Number(this.config.get<string | number>('STT_CHUNK_SECONDS', 0)),
      restFallbackEnabled: this.config.get<string>('STT_REST_FALLBACK_ENABLED') === 'true',
      ...(this.config.get<string>('BETA_ACCESS_ENABLED') === 'true' ? { meteredAudio: true } : {}),
    });
  }
}
