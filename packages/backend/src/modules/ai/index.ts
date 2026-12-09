/**
 * AI Module - Public API
 *
 * This module exports all AI-related components
 * for use in other parts of the application.
 */

// Module
export { AiModule } from './ai.module';

// Controller
export { AiController } from './ai.controller';

// Services
export {
  GenerationTaskService,
  GenerationTask,
  GenerationEvent,
  GenerationEventType,
} from './services/generation-task.service';

// DTOs
export {
  // Generate Canvas
  GenerateCanvasDto,
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
  Language,
  // Generate Response
  GenerateResponseDto,
  GenerationTaskStatus,
  // Generation Status
  GenerationStatusDto,
  GenerationProgressDto,
  GenerationResultPreviewDto,
  GenerationErrorDto,
  GenerationRequestSummaryDto,
  // Credit Estimate
  EstimateCreditsDto,
  CreditEstimateDto,
  CreditBreakdownDto,
  // Template
  TemplateDto,
  TemplateListDto,
  TemplateExampleDto,
  TemplateCategory,
  // History
  HistoryQueryDto,
  GenerationHistoryDto,
  GenerationHistoryItemDto,
  PaginationMetaDto,
  HistorySortOrder,
} from './dto';

// Layout exports
export { LayoutService, LayoutAlgorithmName } from './layout';

// Provider exports
export {
  LLMProvider,
  BaseLLMProvider,
  GenerateOptions,
  GenerateChunk,
  GenerateChunkType,
  TokenUsage,
  CreditEstimate,
  ProviderHealth,
  ClaudeProvider,
  OpenAIProvider,
} from './providers';

// Prompt exports
export { PromptService } from './prompts';
