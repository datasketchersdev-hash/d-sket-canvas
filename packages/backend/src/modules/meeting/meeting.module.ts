import { Module } from '@nestjs/common';
import { BetaModule } from '../beta/beta.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { MeetingController } from './meeting.controller';
import { MeetingService } from './meeting.service';
import { MeetingDiagramService } from './meeting-diagram.service';
import { MeetingAgendaService } from './meeting-agenda.service';
import { MeetingAgendaController } from './meeting-agenda.controller';
import { MeetingTerminationService } from './meeting-termination.service';
import { CanvasModule } from '../canvas/canvas.module';
import { StructuringService } from './structuring/structuring.service';
import { AnthropicStructuringProvider } from './structuring/anthropic-structuring.provider';
import { STRUCTURING_PROVIDER } from './structuring/structuring-provider.interface';
import { TranscriptBufferService } from './transcript-buffer.service';
import { GoogleSTTProvider } from '../../common/stt/providers/google-stt.provider';
import { SttConfigService } from './stt/stt-config.service';
import { SttConfigController } from './stt/stt-config.controller';
import { MeetingSession } from '../../entities/meeting-session.entity';
import { MeetingTranscript } from '../../entities/meeting-transcript.entity';
import { MeetingAudioJob } from '../../entities/meeting-audio-job.entity';
import { MeetingStructuringEvent } from '../../entities/meeting-structuring-event.entity';
import { Canvas } from '../../entities/canvas.entity';
import { MeetingTemplate } from '../../entities/meeting-template.entity';
import { MeetingTemplateService } from './meeting-template.service';
import { MeetingStructuringEventService } from './meeting-structuring-event.service';
import { MeetingStructuringPipelineService } from './meeting-structuring-pipeline.service';
import { StructuringContextService } from './structuring/structuring-context.service';
import { StructuringLayoutService } from './structuring/structuring-layout.service';
import { ContextRetrievalPipelineService } from './structuring/context-retrieval/context-retrieval-pipeline.service';
import { MeetingContextWorkingSetService } from './structuring/context-retrieval/working-set.service';
import { BM25IndexService } from './structuring/context-retrieval/bm25-index.service';
import { PronounFallbackService } from './structuring/context-retrieval/pronoun-fallback.service';
import { EMBEDDING_PROVIDER } from './structuring/embedding/embedding-provider.interface';
import { OpenAIEmbeddingProvider } from './structuring/embedding/openai-embedding.provider';
import { EmbeddingCacheService } from './structuring/embedding/embedding-cache.service';
import { EmbeddingMetricsService } from './structuring/embedding/embedding-metrics.service';
import { NodeDedupProvenanceService } from './structuring/structuring-dedup-provenance.service';
import { MockSTTProvider } from '../../mock/mock-stt.provider';
import { MockEmbeddingProvider } from './structuring/embedding/mock-embedding.provider';
import { CreditModule } from '../credit/credit.module';
import { AiModule } from '../ai/ai.module';
import { MeetingAudioSttQueueService } from './meeting-audio-stt-queue.service';
import { MeetingAudioJobRepository } from './repositories/meeting-audio-job.repository';
import { STTModule } from '../../common/stt/stt.module';
import { MetricsModule } from '../../common/metrics/metrics.module';
import {
  TypeOrmMeetingSessionRepository,
  MEETING_SESSION_REPOSITORY,
  TypeOrmMeetingTranscriptRepository,
  MEETING_TRANSCRIPT_REPOSITORY,
  TypeOrmMeetingCanvasRepository,
  MEETING_CANVAS_REPOSITORY,
  TypeOrmMeetingTemplateRepository,
  MEETING_TEMPLATE_REPOSITORY,
  TypeOrmMeetingStructuringEventRepository,
  MEETING_STRUCTURING_EVENT_REPOSITORY,
} from './repositories';

/**
 * MeetingModule
 *
 * Provides REST endpoints and business logic for meeting sessions:
 * - Session lifecycle (start / pause / resume / end)
 * - Transcript storage (REST fallback + audio upload with Whisper STT)
 * - Credit accounting (sessionStart flat cost)
 * - AI structuring pipeline (StructuringService + TranscriptBufferService)
 * - AI session summary on end (via MeetingService)
 *
 * WebSocket events (meeting:start / meeting:transcript / …) are handled
 * by CanvasGateway which injects MeetingService via GatewayModule.
 *
 * P1-A: STTModule (common/stt) provides STTService globally.
 *       CanvasSTTProvider/WhisperProvider/OpenAIWhisperProvider are no longer
 *       registered here — they are provided by STTModule.
 *       GoogleSTTProvider is kept here as a local provider (meeting-specific).
 */
@Module({
  imports: [
    BetaModule,
    ConfigModule,
    CanvasModule,
    TypeOrmModule.forFeature([
      MeetingSession,
      MeetingTranscript,
      MeetingAudioJob,
      MeetingStructuringEvent,
      Canvas,
      MeetingTemplate,
    ]),
    CreditModule,
    AiModule,
    STTModule,
    MetricsModule,
    // memoryStorage is used — buffers passed directly to STT/storage without writing to disk.
    // Max 500 MB to accommodate recording uploads (#186); audio chunks are much smaller.
    MulterModule.register({
      limits: {
        fileSize: 500 * 1024 * 1024, // 500 MB (recording upload)
      },
    }),
  ],
  controllers: [MeetingController, SttConfigController, MeetingAgendaController],
  providers: [
    MeetingService,
    MeetingDiagramService,
    MeetingAgendaService,
    MeetingTerminationService,
    // Repository providers (P0 Step 6)
    TypeOrmMeetingSessionRepository,
    { provide: MEETING_SESSION_REPOSITORY, useExisting: TypeOrmMeetingSessionRepository },
    TypeOrmMeetingTranscriptRepository,
    { provide: MEETING_TRANSCRIPT_REPOSITORY, useExisting: TypeOrmMeetingTranscriptRepository },
    TypeOrmMeetingCanvasRepository,
    { provide: MEETING_CANVAS_REPOSITORY, useExisting: TypeOrmMeetingCanvasRepository },
    TypeOrmMeetingTemplateRepository,
    { provide: MEETING_TEMPLATE_REPOSITORY, useExisting: TypeOrmMeetingTemplateRepository },
    TypeOrmMeetingStructuringEventRepository,
    { provide: MEETING_STRUCTURING_EVENT_REPOSITORY, useExisting: TypeOrmMeetingStructuringEventRepository },
    AnthropicStructuringProvider,
    { provide: STRUCTURING_PROVIDER, useExisting: AnthropicStructuringProvider },
    StructuringService,
    TranscriptBufferService,
    // GoogleSTTProvider stays local — Google credentials are meeting-specific
    GoogleSTTProvider,
    MeetingAudioSttQueueService,
    MeetingAudioJobRepository,
    // #1276: USE_MOCK_STT=true → MockSTTProvider 활성화
    ...(process.env.USE_MOCK_STT === 'true' ? [MockSTTProvider] : []),
    MeetingTemplateService,
    MeetingStructuringEventService,
    MeetingStructuringPipelineService,
    StructuringContextService,
    StructuringLayoutService,
    ContextRetrievalPipelineService,
    MeetingContextWorkingSetService,
    BM25IndexService,
    PronounFallbackService,
    EmbeddingMetricsService,
    EmbeddingCacheService,
    // #1276: USE_MOCK_EMBEDDING=true → MockEmbeddingProvider로 swap
    {
      provide: EMBEDDING_PROVIDER,
      useClass:
        process.env.USE_MOCK_EMBEDDING === 'true' ? MockEmbeddingProvider : OpenAIEmbeddingProvider,
    },
    NodeDedupProvenanceService,
    SttConfigService,
  ],
  exports: [
    MeetingService,
    MeetingDiagramService,
    MeetingTerminationService,
    StructuringService,
    TranscriptBufferService,
    MeetingTemplateService,
    MeetingStructuringEventService,
    MeetingStructuringPipelineService,
    StructuringContextService,
    StructuringLayoutService,
    ContextRetrievalPipelineService,
    MeetingContextWorkingSetService,
    MeetingAudioSttQueueService,
    SttConfigService,
  ],
})
export class MeetingModule {}
