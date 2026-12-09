import { ConfigService } from '@nestjs/config';
import { operatorEndpoint } from '../config/operator-endpoint';

const endpointKey = {
  'faster-whisper': 'WHISPER_API_URL',
  'openai-whisper': 'STT_WHISPER_BASE_URL',
  'canvas-stt': 'CANVAS_STT_URL',
} as const;
export type OperatorSttProvider = keyof typeof endpointKey;

export function configuredSttProvider(config: ConfigService): OperatorSttProvider | undefined {
  const choice = config.get<string>('STT_BACKEND_PROVIDER')?.trim();
  if (choice !== 'faster-whisper' && choice !== 'openai-whisper' && choice !== 'canvas-stt') return undefined;
  if (!operatorEndpoint(config.get<string>(endpointKey[choice]))) return undefined;
  if (choice === 'openai-whisper' && !config.get<string>('STT_WHISPER_API_KEY')?.trim()) return undefined;
  return choice;
}
