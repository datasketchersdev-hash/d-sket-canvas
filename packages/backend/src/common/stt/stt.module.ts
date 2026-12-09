import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CanvasSTTProvider } from './providers/canvas-stt.provider';
import { WhisperProvider } from './providers/whisper.provider';
import { OpenAIWhisperProvider } from './providers/openai-whisper.provider';
import { STTService } from './stt.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    CanvasSTTProvider,
    WhisperProvider,
    OpenAIWhisperProvider,
    STTService,
  ],
  exports: [
    STTService,
    CanvasSTTProvider,
    WhisperProvider,
    OpenAIWhisperProvider,
  ],
})
export class STTModule {}
