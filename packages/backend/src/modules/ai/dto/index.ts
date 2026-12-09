/**
 * AI Module DTOs - Public API
 */

// Generate Canvas DTO and enums
export {
  GenerateCanvasDto,
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
  Language,
} from './generate-canvas.dto';

// Generate Response DTO
export { GenerateResponseDto, GenerationTaskStatus } from './generate-response.dto';

// Generation Status DTO
export {
  GenerationStatusDto,
  GenerationProgressDto,
  GenerationResultPreviewDto,
  GenerationErrorDto,
  GenerationRequestSummaryDto,
} from './generation-status.dto';

// Credit Estimate DTO
export { EstimateCreditsDto, CreditEstimateDto, CreditBreakdownDto } from './credit-estimate.dto';

// Template DTO
export { TemplateDto, TemplateListDto, TemplateExampleDto, TemplateCategory } from './template.dto';

// History DTO
export {
  HistoryQueryDto,
  GenerationHistoryDto,
  GenerationHistoryItemDto,
  PaginationMetaDto,
  HistorySortOrder,
} from './history.dto';

// Report DTOs (AI-001)
export {
  GenerateReportDto,
  GenerateReportResponseDto,
  ReportOutputType,
  ReportLanguage,
} from './generate-report.dto';
export { ReportPreviewDto, ReportPreviewQueryDto } from './report-preview.dto';

// BYOK DTOs (AI-BYOK-001)
export { UpsertAiKeyDto, AiKeyResponseDto } from './user-ai-key.dto';

// Chat Generate DTO (AI-GEN-003)
export { ChatGenerateDto, ChatMessageDto } from './chat-generate.dto';
