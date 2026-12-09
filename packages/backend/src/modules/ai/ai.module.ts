import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiController } from './ai.controller';
import { AiKeysController } from './ai-keys.controller';
import { AiService } from './ai.service';
import { AiCostCalculator } from './services/ai-cost-calculator.service';
import { GenerationTaskService } from './services/generation-task.service';
import { CanvasSerializerService } from './services/canvas-serializer.service';
import { ReportGenerationService } from './services/report-generation.service';
import { CanvasReportService } from './services/canvas-report.service';
import { EncryptionService } from './services/encryption.service';
import { MermaidConverterService } from './services/mermaid-converter.service';
import { UserAiKeyService } from './services/user-ai-key.service';
import { AiUsageCapGuard } from './guards/ai-usage-cap.guard';
import { OpenAIProxyCircuitBreakerService } from './services/openai-proxy-circuit-breaker.service';

// Entities
import { User, Canvas } from '../../entities';
import { Subscription } from '../../entities/subscription.entity';
import { UserAiKey } from '../../entities/user-ai-key.entity';

// Repositories
import {
  AI_USER_REPOSITORY,
  AI_CANVAS_REPOSITORY,
  AI_SUBSCRIPTION_REPOSITORY,
  AI_USER_AI_KEY_REPOSITORY,
  TypeOrmAiUserRepository,
  TypeOrmAiCanvasRepository,
  TypeOrmAiSubscriptionRepository,
  TypeOrmAiUserAiKeyRepository,
} from './repositories';

// Modules
import { CreditModule } from '../credit/credit.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { CanvasModule } from '../canvas/canvas.module';

// Layout service and algorithms
import { LayoutService } from './layout/layout.service';
import { TreeLayout } from './layout/tree.layout';
import { RadialLayout } from './layout/radial.layout';
import { ForceDirectedLayout } from './layout/force-directed.layout';
import { GridLayout, LayeredGridLayout } from './layout/grid.layout';
import { SequenceLayout } from './layout/sequence.layout';

// LLM Providers
import { ClaudeProvider } from './providers/claude.provider';
import { OpenAIProvider } from './providers/openai.provider';
import { GeminiProvider } from './providers/gemini.provider';

// Prompt Service
import { PromptService } from './prompts/prompt.service';
import { PromptBuilderService } from './prompts/prompt-builder.service';

/**
 * AI Module
 *
 * This module handles all AI-powered canvas generation functionality including:
 * - AI-powered diagram generation from natural language prompts
 * - Multiple LLM provider support (Claude, OpenAI)
 * - Automatic layout algorithms for generated diagrams
 * - Rate limiting for AI endpoints
 * - Generation task management and progress tracking
 * - BYOK (Bring Your Own Key): user-registered AI API keys with usage cap exemption
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via AiController + AiKeysController
 * - Task management via GenerationTaskService
 * - Multiple layout algorithms (tree, radial, force-directed, grid)
 * - LLM abstraction layer for provider flexibility
 * - Encrypted BYOK key storage via EncryptionService + UserAiKeyService
 *
 * Dependencies:
 * - RedisConfigService: For rate limiting and task persistence
 * - User/Canvas entities: For database operations
 * - CreditModule: For credit management via CreditService
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, Canvas, Subscription, UserAiKey]),
    CreditModule,
    SubscriptionModule,
    CanvasModule,
  ],
  controllers: [AiController, AiKeysController],
  providers: [
    // Repository providers
    { provide: AI_USER_REPOSITORY, useClass: TypeOrmAiUserRepository },
    { provide: AI_CANVAS_REPOSITORY, useClass: TypeOrmAiCanvasRepository },
    { provide: AI_SUBSCRIPTION_REPOSITORY, useClass: TypeOrmAiSubscriptionRepository },
    { provide: AI_USER_AI_KEY_REPOSITORY, useClass: TypeOrmAiUserAiKeyRepository },

    // Core services
    AiService,
    AiCostCalculator,
    MermaidConverterService,
    GenerationTaskService,
    CanvasSerializerService,
    ReportGenerationService,
    CanvasReportService,

    // BYOK services (AI-BYOK-001)
    EncryptionService,
    UserAiKeyService,

    // Guards
    AiUsageCapGuard,

    // Proxy circuit breaker (#1130)
    OpenAIProxyCircuitBreakerService,

    // Layout algorithms
    LayoutService,
    TreeLayout,
    RadialLayout,
    ForceDirectedLayout,
    GridLayout,
    LayeredGridLayout,
    SequenceLayout,

    // LLM Providers
    ClaudeProvider,
    {
      provide: OpenAIProvider,
      useFactory: (cs: ConfigService): OpenAIProvider => new OpenAIProvider(cs),
      inject: [ConfigService],
    },
    GeminiProvider,

    // Prompt Services
    PromptService,
    PromptBuilderService,
  ],
  exports: [
    AiService,
    AiCostCalculator,
    GenerationTaskService,
    CanvasSerializerService,
    ReportGenerationService,
    CanvasReportService,
    AiUsageCapGuard,
    LayoutService,
    ClaudeProvider,
    OpenAIProvider,
    GeminiProvider,
    PromptService,
    PromptBuilderService,
    // Export BYOK services for potential use by other modules
    UserAiKeyService,
    EncryptionService,
    OpenAIProxyCircuitBreakerService,
  ],
})
export class AiModule {}
