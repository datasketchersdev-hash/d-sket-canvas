import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  ParseUUIDPipe,
  Sse,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../common/errors';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiExtraModels,
  ApiQuery,
} from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NoETag } from '../../common/etag';
import { AIRateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { SseErrorCode } from './constants/sse-error-code';
import { AiUsageCapGuard } from './guards/ai-usage-cap.guard';
import { GenerationTaskService } from './services/generation-task.service';
import { CanvasReportService } from './services/canvas-report.service';
import { CreditService } from '../credit/credit.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { AiService } from './ai.service';
import { AiCostCalculator } from './services/ai-cost-calculator.service';
import {
  GenerateCanvasDto,
  GenerateResponseDto,
  GenerationStatusDto,
  EstimateCreditsDto,
  CreditEstimateDto,
  TemplateDto,
  TemplateListDto,
  HistoryQueryDto,
  GenerationHistoryDto,
  GenerationHistoryItemDto,
  PaginationMetaDto,
  DiagramType,
  DiagramLanguage,
  TemplateCategory,
  GenerateReportDto,
  GenerateReportResponseDto,
  ReportOutputType,
  ReportLanguage,
  ReportPreviewDto,
  ReportPreviewQueryDto,
  ChatGenerateDto,
} from './dto';
import { AnalyzeImageDto, AnalyzeImageResponseDto } from './dto/analyze-image.dto';
import { RefineRequestDto } from './dto/refine-request.dto';

/**
 * AI Controller
 *
 * Handles AI-powered canvas generation endpoints.
 * All routes require JWT authentication and are subject to rate limiting.
 */
@ApiTags('AI Generation')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('ai')
@ApiExtraModels(
  GenerateCanvasDto,
  GenerateResponseDto,
  GenerationStatusDto,
  CreditEstimateDto,
  TemplateDto,
)
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly generationTaskService: GenerationTaskService,
    private readonly subscriptionService: SubscriptionService,
    private readonly aiService: AiService,
    private readonly costCalculator: AiCostCalculator,
    private readonly creditService: CreditService,
    private readonly canvasReportService: CanvasReportService,
  ) {}

  /**
   * Generate canvas with AI
   */
  @Post('generate')
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Generate canvas with AI',
    description:
      'Initiates an AI-powered canvas generation task. Returns a task ID for tracking progress. Requires sufficient credits.',
  })
  @ApiBody({ type: GenerateCanvasDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Generation task started successfully',
    type: GenerateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - validation failed',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.PAYMENT_REQUIRED,
    description: 'Insufficient credits for generation',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Rate limit exceeded',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Internal server error during generation',
  })
  async generateCanvas(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateCanvasDto,
  ): Promise<GenerateResponseDto> {
    // Plan-based prompt length validation
    const subscription = await this.subscriptionService.getCurrentSubscription(userId);
    const planType = subscription?.plan?.type ?? 'free';
    const maxPromptLength = planType === 'free' ? 2000 : 10000;
    if (dto.prompt.length > maxPromptLength) {
      throw new BadRequestException(
        `Prompt exceeds maximum length of ${maxPromptLength} characters for ${planType} plan`,
      );
    }

    // Calculate estimated credits
    const estimatedCredits = this.costCalculator.estimate({
      diagramType: dto.diagramType,
      maxNodes: dto.maxNodes ?? 30,
      style: dto.style,
      promptLength: dto.prompt.length,
    });

    // Check if user has enough credits
    const hasCredits = await this.creditService.hasEnoughCredits(userId, estimatedCredits);
    if (!hasCredits) {
      throw new BusinessException(
        ErrorCode.CREDIT_INSUFFICIENT,
        'Insufficient credits for generation',
        HttpStatus.PAYMENT_REQUIRED,
        {
          requiredCredits: estimatedCredits,
          currentBalance: await this.creditService.getBalance(userId),
        },
      );
    }

    // Create generation task
    const task = await this.generationTaskService.createTask(userId, dto, estimatedCredits);

    // Start async processing via service
    this.generationTaskService.processAsync(task.taskId).catch(error => {
      this.logger.error(`Unhandled error in generation ${task.taskId}: ${error}`);
    });

    // Calculate estimated time based on complexity
    const estimatedTimeSeconds = this.costCalculator.calculateEstimatedTime(
      dto.maxNodes || 30,
      dto.style,
    );

    return {
      taskId: task.taskId,
      status: task.status,
      estimatedCredits,
      estimatedTimeSeconds,
      createdAt: task.createdAt,
      canvasId: dto.canvasId,
      streamUrl: `/api/v1/ai/generate/${task.taskId}/stream`,
    };
  }

  /**
   * Refine existing canvas with natural language (#1177)
   *
   * Takes the current canvas state + a user instruction and generates
   * a refined version. Reuses the same LLM provider pipeline as generate.
   * Separate from meeting structuring (incremental) — this is user-initiated.
   */
  @Post('generate/refine')
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Refine canvas with natural language instruction' })
  async refineCanvas(
    @CurrentUser('id') userId: string,
    @Body() dto: RefineRequestDto,
  ): Promise<GenerateResponseDto> {
    // Build refine prompt: serialize current canvas + user instruction
    const nodesSummary = (
      dto.currentNodes as Array<{ id?: string; data?: { label?: string; text?: string } }>
    )
      .slice(0, 50) // Cap context to avoid token overflow
      .map(n => `[${n.id}] ${n.data?.label ?? n.data?.text ?? ''}`)
      .join('\n');

    const refinedPrompt = [
      '## Current Canvas Nodes',
      nodesSummary,
      '',
      '## User Refinement Instruction',
      dto.instruction,
      '',
      '## Task',
      'Modify the above canvas based on the user instruction. Keep existing node IDs where possible.',
      'Output the complete updated canvas JSON.',
    ].join('\n');

    // Estimate credits (smaller than full generation)
    const estimatedCredits = Math.max(
      1,
      this.costCalculator.estimate({
        diagramType: this.resolveDiagramType(dto.diagramType),
        maxNodes: Math.min(dto.currentNodes.length + 10, 50),
        promptLength: refinedPrompt.length,
      }),
    );

    const hasCredits = await this.creditService.hasEnoughCredits(userId, estimatedCredits);
    if (!hasCredits) {
      throw new BusinessException(
        ErrorCode.CREDIT_INSUFFICIENT,
        'Insufficient credits for refinement',
        HttpStatus.PAYMENT_REQUIRED,
        { requiredCredits: estimatedCredits },
      );
    }

    // Create task using the refined prompt
    const generateDto: GenerateCanvasDto = {
      prompt: refinedPrompt,
      diagramType: this.resolveDiagramType(dto.diagramType),
      canvasId: dto.canvasId,
      language: this.resolveDiagramLanguage(dto.language),
      provider: dto.provider,
      model: dto.model,
      maxNodes: Math.min(dto.currentNodes.length + 10, 50),
    };

    const task = await this.generationTaskService.createTask(userId, generateDto, estimatedCredits);

    this.generationTaskService.processAsync(task.taskId).catch(error => {
      this.logger.error(`Unhandled error in refine ${task.taskId}: ${error}`);
    });

    // Metric: track refine calls separately
    this.logger.log(
      `[refine] userId=${userId} nodes=${dto.currentNodes.length} instruction="${dto.instruction.substring(0, 50)}..." taskId=${task.taskId}`,
    );

    return {
      taskId: task.taskId,
      status: task.status,
      estimatedCredits,
      estimatedTimeSeconds: this.costCalculator.calculateEstimatedTime(generateDto.maxNodes ?? 30),
      createdAt: task.createdAt,
      canvasId: dto.canvasId,
      streamUrl: `/api/v1/ai/generate/${task.taskId}/stream`,
    };
  }

  /**
   * Stream generation progress (SSE)
   */
  @Get('generate/:taskId/stream')
  @Sse()
  @NoETag()
  @ApiOperation({
    summary: 'Stream generation progress',
    description: 'Server-Sent Events (SSE) endpoint for real-time generation progress updates.',
  })
  @ApiParam({
    name: 'taskId',
    type: 'string',
    format: 'uuid',
    description: 'Generation task ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'SSE stream for progress updates',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async streamGeneration(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser('id') userId: string,
    @Query('lastSeq') lastSeqStr?: string,
  ): Promise<Observable<MessageEvent>> {
    // Validate task belongs to user before starting SSE stream
    await this.generationTaskService.getTaskForUser(taskId, userId);

    // #950: Parse lastSeq for reconnect catchup (undefined = first connection)
    const lastSeq = lastSeqStr !== undefined ? parseInt(lastSeqStr, 10) : undefined;

    return this.generationTaskService.subscribeToTaskAsSSE(taskId, lastSeq);
  }

  /**
   * Get generation status
   */
  @Get('generate/:taskId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get generation status',
    description: 'Returns the current status and progress of a generation task.',
  })
  @ApiParam({
    name: 'taskId',
    type: 'string',
    format: 'uuid',
    description: 'Generation task ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Generation task status',
    type: GenerationStatusDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getGenerationStatus(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser('id') userId: string,
  ): Promise<GenerationStatusDto> {
    const task = await this.generationTaskService.getTaskForUser(taskId, userId);

    return {
      taskId: task.taskId,
      userId: task.userId,
      status: task.status,
      request: {
        prompt: task.request.prompt,
        diagramType: task.request.diagramType,
        style: task.request.style,
        maxNodes: task.request.maxNodes,
        language: task.request.language,
      },
      progress: task.progress,
      result: task.result,
      error: task.error,
      creditsUsed: task.creditsUsed,
      createdAt: task.createdAt,
      startedAt: task.startedAt,
      completedAt: task.completedAt,
    };
  }

  /**
   * Cancel ongoing generation
   */
  @Post('generate/:taskId/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Cancel ongoing generation',
    description:
      'Cancels an in-progress generation task. No credits are refunded for cancelled tasks.',
  })
  @ApiParam({
    name: 'taskId',
    type: 'string',
    format: 'uuid',
    description: 'Generation task ID',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Task cancelled successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Task cannot be cancelled (already completed/failed/cancelled)',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Task not found',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async cancelGeneration(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    // Abort the ongoing API call immediately via service
    this.generationTaskService.abortTask(taskId);

    await this.generationTaskService.cancelTask(taskId, userId);
  }

  /**
   * Estimate credits for generation
   */
  @Get('estimate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Estimate credits for generation',
    description:
      'Returns the estimated credit cost for a generation request based on diagram type and complexity.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Credit estimation',
    type: CreditEstimateDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - validation failed',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async estimateCredits(
    @Query() query: EstimateCreditsDto,
    @CurrentUser('id') userId: string,
  ): Promise<CreditEstimateDto> {
    const currentBalance = await this.creditService.getBalance(userId);

    const { baseCost, complexityCost, styleCost, promptLengthCost, total } =
      this.costCalculator.estimateWithBreakdown({
        diagramType: query.diagramType,
        maxNodes: query.maxNodes ?? 30,
        style: query.style,
        promptLength: query.promptLength ?? 0,
      });

    const estimatedTimeSeconds = this.costCalculator.calculateEstimatedTime(
      query.maxNodes || 30,
      query.style,
    );

    return {
      estimatedCredits: total,
      breakdown: {
        baseCost,
        complexityCost,
        styleCost,
        promptLengthCost,
        total,
      },
      estimatedTimeSeconds,
      currentBalance,
      balanceAfter: currentBalance - total,
      hasSufficientCredits: currentBalance >= total,
    };
  }

  /**
   * Get current user's monthly AI usage vs plan cap
   */
  @Get('usage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get monthly AI usage',
    description:
      'Returns current month AI credit usage, plan limit, and remaining credits. Used to show usage caps and upgrade prompts.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Monthly AI usage statistics',
    schema: {
      properties: {
        planType: { type: 'string', example: 'pro' },
        monthlyLimit: { type: 'number', example: 500 },
        currentBalance: { type: 'number', example: 120 },
        estimatedUsed: { type: 'number', example: 380 },
        remainingCredits: { type: 'number', example: 120 },
        usagePercent: { type: 'number', example: 76 },
        isOverCap: { type: 'boolean', example: false },
        upgradeUrl: { type: 'string', example: '/settings/billing' },
        purchaseCreditsUrl: { type: 'string', example: '/settings/credits/purchase' },
      },
    },
  })
  async getMonthlyUsage(@CurrentUser('id') userId: string): Promise<unknown> {
    return this.aiService.getMonthlyUsage(userId);
  }

  // ============================================================================
  // AI-001: Canvas Report Generation
  // ============================================================================

  /**
   * Generate AI report from canvas
   * POST /api/v1/ai/canvas/:canvasId/report
   */
  @Post('canvas/:canvasId/report')
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '캔버스 AI 보고서 생성',
    description:
      '캔버스 노드/엣지를 LLM으로 분석해 보고서를 생성합니다. Pro 플랜 이상 필요. 크레딧 소모.',
  })
  @ApiParam({ name: 'canvasId', type: 'string', description: '캔버스 ID' })
  @ApiBody({ type: GenerateReportDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: '보고서 생성 성공',
    type: GenerateReportResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: '캔버스가 비어있거나 입력 오류' })
  @ApiResponse({ status: HttpStatus.PAYMENT_REQUIRED, description: '크레딧 부족' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: '캔버스 접근 권한 없음' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: '캔버스 없음' })
  async generateCanvasReport(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Body() dto: GenerateReportDto,
    @CurrentUser('id') userId: string,
  ): Promise<GenerateReportResponseDto> {
    return this.canvasReportService.generateReport(canvasId, userId, dto, 'canvas_report');
  }

  /**
   * Generate AI report as SSE stream
   * GET /api/v1/ai/canvas/:canvasId/report/stream
   *
   * FE (reportApi.ts) calls this with Accept: text/event-stream.
   * Wraps the synchronous generateReport() call into SSE events:
   *   { type: 'chunk', text }  — single event carrying the full report text
   *   { type: 'done', creditsUsed, truncated, includedNodeCount, metadata }
   *   { type: 'error', message }
   */
  @Get('canvas/:canvasId/report/stream')
  @Sse()
  @NoETag()
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @ApiOperation({
    summary: '캔버스 AI 보고서 SSE 스트림',
    description: 'SSE 스트림으로 보고서를 반환합니다. chunk → done 순서로 이벤트가 전달됩니다.',
  })
  @ApiParam({ name: 'canvasId', type: 'string', description: '캔버스 ID' })
  @ApiQuery({ name: 'outputType', enum: ReportOutputType, required: true })
  @ApiQuery({ name: 'language', type: 'string', required: false })
  @ApiQuery({ name: 'context', type: 'string', required: false })
  @ApiResponse({ status: HttpStatus.OK, description: 'SSE 스트림 시작' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: '캔버스 접근 권한 없음' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: '캔버스 없음' })
  streamCanvasReport(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Query('outputType') outputType: ReportOutputType,
    @Query('language') language: string | undefined,
    @Query('context') context: string | undefined,
    @CurrentUser('id') userId: string,
  ): Observable<MessageEvent> {
    return new Observable<MessageEvent>(subscriber => {
      (async (): Promise<void> => {
        try {
          const resolvedOutputType = outputType ?? ReportOutputType.SUMMARY;
          const result = await this.canvasReportService.generateReport(
            canvasId,
            userId,
            {
              outputType: resolvedOutputType,
              language: this.resolveReportLanguageForCanvasReport(language),
              context,
            },
            'canvas_report_stream',
          );

          // 9. Emit chunk event (full report text as single chunk)
          subscriber.next({ data: { type: 'chunk', text: result.content } } as MessageEvent);

          // 10. Emit done event
          subscriber.next({
            data: {
              type: 'done',
              creditsUsed: result.creditsUsed,
              truncated: result.truncated,
              includedNodeCount: result.includedNodeCount,
              metadata: result.metadata,
            },
          } as MessageEvent);

          subscriber.complete();
        } catch (err) {
          let code = SseErrorCode.GENERATION_FAILED;
          let message = err instanceof Error ? err.message : 'Internal server error';

          if (err instanceof NotFoundException) {
            code = SseErrorCode.CANVAS_NOT_FOUND;
          } else if (err instanceof BusinessException) {
            if (err.errorCode === ErrorCode.CANVAS_ACCESS_DENIED) {
              code = SseErrorCode.PERMISSION_DENIED;
            } else if (err.errorCode === ErrorCode.CANVAS_EMPTY) {
              code = SseErrorCode.CANVAS_EMPTY;
            } else if (err.errorCode === ErrorCode.CREDIT_INSUFFICIENT) {
              const extra = err.getResponse() as { message?: string; requiredCredits?: number; currentBalance?: number };
              const requiredCredits = (extra?.requiredCredits as number | undefined) ?? 'unknown';
              const currentBalance = (extra?.currentBalance as number | undefined) ?? 'unknown';
              message = `Insufficient credits. Required: ${requiredCredits}, Balance: ${currentBalance}`;
              code = SseErrorCode.INSUFFICIENT_CREDITS;
            } else {
              code = SseErrorCode.GENERATION_FAILED;
            }
          }

          subscriber.next({
            data: { type: 'error', code, message },
          } as MessageEvent);
          subscriber.complete();
        }
      })();
    });
  }

  private resolveDiagramType(value: string | undefined): DiagramType {
    if (value && Object.values(DiagramType).includes(value as DiagramType)) {
      return value as DiagramType;
    }
    return DiagramType.AUTO;
  }

  private resolveDiagramLanguage(value: string | undefined): DiagramLanguage | undefined {
    if (!value) {
      return undefined;
    }
    return Object.values(DiagramLanguage).includes(value as DiagramLanguage)
      ? (value as DiagramLanguage)
      : undefined;
  }

  private resolveReportLanguageForCanvasReport(
    value: string | undefined,
  ): ReportLanguage | undefined {
    if (!value) {
      return undefined;
    }
    return Object.values(ReportLanguage).includes(value as ReportLanguage)
      ? (value as ReportLanguage)
      : undefined;
  }

  /**
   * Preview serialized canvas (no LLM call, no credits)
   * GET /api/v1/ai/canvas/:canvasId/report/preview
  */
  @Get('canvas/:canvasId/report/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '캔버스 직렬화 미리보기 (크레딧 소모 없음)',
    description: '직렬화된 캔버스 텍스트와 outputType별 예상 크레딧을 반환합니다. LLM 호출 없음.',
  })
  @ApiParam({ name: 'canvasId', type: 'string', description: '캔버스 ID' })
  @ApiQuery({ name: 'outputType', enum: ReportOutputType, required: false })
  @ApiResponse({ status: HttpStatus.OK, description: '미리보기 반환 성공', type: ReportPreviewDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: '캔버스 접근 권한 없음' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: '캔버스 없음' })
  async getCanvasReportPreview(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Query() query: ReportPreviewQueryDto,
    @CurrentUser('id') userId: string,
  ): Promise<ReportPreviewDto> {
    return this.canvasReportService.getReportPreview(canvasId, userId, query);
  }

  /**
   * Get available prompt templates
   */
  @Get('templates')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get available prompt templates',
    description: 'Returns a list of pre-built prompt templates for various diagram types.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of available templates',
    type: TemplateListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  getTemplates(): TemplateListDto {
    // In a production system, templates would come from a database
    const templates: TemplateDto[] = [
      {
        id: 'flowchart-auth',
        name: 'Authentication Flow',
        description: 'Generate authentication and authorization flowcharts',
        diagramType: DiagramType.FLOWCHART,
        category: TemplateCategory.SOFTWARE,
        promptTemplate: 'Create a flowchart showing the {process_name} process including {steps}',
        placeholders: ['process_name', 'steps'],
        examples: [
          {
            prompt:
              'Create a flowchart showing the user login process including email/password validation, 2FA, and session management',
            description: 'User login flow with 2FA',
          },
          {
            prompt:
              'Create a flowchart showing the OAuth 2.0 authorization code flow including token refresh',
            description: 'OAuth 2.0 authorization',
          },
        ],
        tags: ['authentication', 'security', 'user-flow'],
        estimatedCredits: 5,
        isPremium: false,
        thumbnailUrl: undefined,
        usageCount: 1250,
        rating: 4.5,
      },
      {
        id: 'erd-database',
        name: 'Database ERD',
        description: 'Generate entity-relationship diagrams for database schemas',
        diagramType: DiagramType.ERD,
        category: TemplateCategory.SOFTWARE,
        promptTemplate: 'Create an ERD for a {system_type} system with entities: {entities}',
        placeholders: ['system_type', 'entities'],
        examples: [
          {
            prompt:
              'Create an ERD for an e-commerce system with entities: users, products, orders, payments, reviews',
            description: 'E-commerce database',
          },
          {
            prompt:
              'Create an ERD for a social media platform with entities: users, posts, comments, likes, followers',
            description: 'Social media database',
          },
        ],
        tags: ['database', 'erd', 'schema', 'data-modeling'],
        estimatedCredits: 6,
        isPremium: false,
        thumbnailUrl: undefined,
        usageCount: 980,
        rating: 4.3,
      },
      {
        id: 'architecture-microservices',
        name: 'Microservices Architecture',
        description: 'Generate system architecture diagrams for microservices',
        diagramType: DiagramType.ARCHITECTURE,
        category: TemplateCategory.SOFTWARE,
        promptTemplate:
          'Design a microservices architecture for {application_type} with services: {services}',
        placeholders: ['application_type', 'services'],
        examples: [
          {
            prompt:
              'Design a microservices architecture for an online marketplace with services: user service, product catalog, order management, payment processing, notification service',
            description: 'E-commerce microservices',
          },
        ],
        tags: ['architecture', 'microservices', 'distributed-systems'],
        estimatedCredits: 8,
        isPremium: true,
        thumbnailUrl: undefined,
        usageCount: 750,
        rating: 4.7,
      },
      {
        id: 'mindmap-brainstorm',
        name: 'Brainstorming Mind Map',
        description: 'Generate mind maps for brainstorming and idea organization',
        diagramType: DiagramType.MINDMAP,
        category: TemplateCategory.GENERAL,
        promptTemplate: 'Create a mind map for {topic} exploring aspects like {aspects}',
        placeholders: ['topic', 'aspects'],
        examples: [
          {
            prompt:
              'Create a mind map for product launch strategy exploring aspects like marketing channels, target audience, pricing, timeline, and resources',
            description: 'Product launch strategy',
          },
        ],
        tags: ['mindmap', 'brainstorming', 'ideas', 'planning'],
        estimatedCredits: 4,
        isPremium: false,
        thumbnailUrl: undefined,
        usageCount: 2100,
        rating: 4.4,
      },
      {
        id: 'process-business',
        name: 'Business Process',
        description: 'Generate business process flow diagrams',
        diagramType: DiagramType.PROCESS,
        category: TemplateCategory.BUSINESS,
        promptTemplate: 'Map the {process_name} process from {start_point} to {end_point}',
        placeholders: ['process_name', 'start_point', 'end_point'],
        examples: [
          {
            prompt:
              'Map the employee onboarding process from job offer acceptance to first day completion',
            description: 'Employee onboarding',
          },
          {
            prompt: 'Map the customer support ticket process from ticket creation to resolution',
            description: 'Support ticket flow',
          },
        ],
        tags: ['business', 'process', 'workflow', 'operations'],
        estimatedCredits: 5,
        isPremium: false,
        thumbnailUrl: undefined,
        usageCount: 1500,
        rating: 4.2,
      },
      {
        id: 'sequence-api',
        name: 'API Sequence Diagram',
        description: 'Generate sequence diagrams for API interactions',
        diagramType: DiagramType.SEQUENCE,
        category: TemplateCategory.SOFTWARE,
        promptTemplate: 'Create a sequence diagram for {operation} involving {participants}',
        placeholders: ['operation', 'participants'],
        examples: [
          {
            prompt:
              'Create a sequence diagram for user checkout involving client, API gateway, order service, payment service, and inventory service',
            description: 'Checkout sequence',
          },
        ],
        tags: ['sequence', 'api', 'interactions', 'software-design'],
        estimatedCredits: 6,
        isPremium: false,
        thumbnailUrl: undefined,
        usageCount: 890,
        rating: 4.5,
      },
    ];

    const categories = [
      TemplateCategory.SOFTWARE,
      TemplateCategory.BUSINESS,
      TemplateCategory.GENERAL,
    ];

    return {
      templates,
      total: templates.length,
      categories,
    };
  }

  /**
   * Get generation history
   */
  @Get('history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get generation history',
    description:
      "Returns the authenticated user's AI generation history with pagination and filtering.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Generation history',
    type: GenerationHistoryDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getHistory(
    @CurrentUser('id') userId: string,
    @Query() query: HistoryQueryDto,
  ): Promise<GenerationHistoryDto> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const { tasks, total } = await this.generationTaskService.getUserTasks(userId, limit, offset);

    // Apply filters
    let filteredTasks = tasks;

    if (query.status) {
      filteredTasks = filteredTasks.filter(t => t.status === query.status);
    }

    if (query.diagramType) {
      filteredTasks = filteredTasks.filter(t => t.request.diagramType === query.diagramType);
    }

    if (query.startDate) {
      const startDate = new Date(query.startDate);
      filteredTasks = filteredTasks.filter(t => t.createdAt >= startDate);
    }

    if (query.endDate) {
      const endDate = new Date(query.endDate);
      filteredTasks = filteredTasks.filter(t => t.createdAt <= endDate);
    }

    const totalCreditsUsed = filteredTasks.reduce((sum, t) => sum + t.creditsUsed, 0);
    const totalGenerations = filteredTasks.length;
    const totalPages = Math.ceil(total / limit);

    const items: GenerationHistoryItemDto[] = filteredTasks.map(task => ({
      taskId: task.taskId,
      prompt: task.request.prompt,
      diagramType: task.request.diagramType as DiagramType,
      status: task.status,
      creditsUsed: task.creditsUsed,
      canvasId: task.result?.canvasId,
      canvasName: undefined, // Would need to join with Canvas table
      thumbnailUrl: task.result?.thumbnailUrl,
      nodeCount: task.result?.nodeCount,
      edgeCount: task.result?.edgeCount,
      errorMessage: task.error?.message,
      createdAt: task.createdAt,
      completedAt: task.completedAt,
      durationMs:
        task.completedAt && task.startedAt
          ? task.completedAt.getTime() - task.startedAt.getTime()
          : undefined,
    }));

    const meta: PaginationMetaDto = {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1,
    };

    return { items, meta, totalCreditsUsed, totalGenerations };
  }

  /**
   * Recommend a diagram type for a given prompt (2-pass approach)
   */
  @Post('recommend-type')
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recommend diagram type for a prompt',
    description:
      'Analyzes the user prompt with a lightweight AI call and returns the best-fit diagram type, confidence score, and reasoning. Deducts 1 credit.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: {
          type: 'string',
          description: 'User prompt to classify',
          example: 'Show the login flow for our app',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Diagram type recommendation',
    schema: {
      properties: {
        recommendedType: { type: 'string', example: 'flowchart' },
        confidence: { type: 'number', example: 0.92 },
        reasoning: { type: 'string', example: 'Prompt describes a flow process' },
      },
    },
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  async recommendDiagramType(
    @CurrentUser('id') userId: string,
    @Body() dto: { prompt: string },
  ): Promise<{ recommendedType: string; confidence: number; reasoning: string }> {
    if (!dto.prompt || dto.prompt.trim().length === 0) {
      throw new BadRequestException('prompt is required');
    }
    return this.aiService.recommendDiagramType(userId, dto.prompt.trim());
  }

  /**
   * Conversational AI canvas generation/modification
   * POST /api/v1/ai/chat
   */
  @Post('chat')
  @UseGuards(AIRateLimitGuard, AiUsageCapGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Conversational AI canvas generation/modification',
    description:
      'Generate or modify canvas through conversation. Supports chat history and selected node context.',
  })
  @ApiBody({ type: ChatGenerateDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Chat generation task started successfully',
    type: GenerateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - validation failed',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.PAYMENT_REQUIRED,
    description: 'Insufficient credits for generation',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Rate limit exceeded',
  })
  async chatGenerate(
    @CurrentUser('id') userId: string,
    @Body() dto: ChatGenerateDto,
  ): Promise<GenerateResponseDto> {
    // 1. 크레딧 계산
    const diagramType = dto.diagramType ?? DiagramType.AUTO;
    const estimatedCredits = this.costCalculator.estimate({
      diagramType,
      maxNodes: 30,
      promptLength: dto.message.length,
    });

    // 2. 크레딧 확인
    const hasCredits = await this.creditService.hasEnoughCredits(userId, estimatedCredits);
    if (!hasCredits) {
      throw new BusinessException(
        ErrorCode.CREDIT_INSUFFICIENT,
        'Insufficient credits for generation',
        HttpStatus.PAYMENT_REQUIRED,
        {
          requiredCredits: estimatedCredits,
          currentBalance: await this.creditService.getBalance(userId),
        },
      );
    }

    // 3. 대화 컨텍스트 포함하여 프롬프트 구성
    const conversationContext = this.buildConversationPrompt(dto);

    // 4. 생성 요청 (기존 GenerateCanvasDto 형태로 변환)
    const generateDto: GenerateCanvasDto = {
      prompt: conversationContext,
      diagramType,
      style: dto.style,
      language: dto.language,
      canvasId: dto.canvasId,
      maxNodes: 30,
    };

    const task = await this.generationTaskService.createTask(userId, generateDto, estimatedCredits);

    this.generationTaskService.processAsync(task.taskId).catch(error => {
      this.logger.error(`Unhandled error in chat generation ${task.taskId}: ${error}`);
    });

    const estimatedTimeSeconds = this.costCalculator.calculateEstimatedTime(30, dto.style);

    return {
      taskId: task.taskId,
      status: task.status,
      estimatedCredits,
      estimatedTimeSeconds,
      createdAt: task.createdAt,
      canvasId: dto.canvasId,
      streamUrl: `/api/v1/ai/generate/${task.taskId}/stream`,
    };
  }

  // ---------------------------------------------------------------------------
  // #63: AI Vision Analysis
  // ---------------------------------------------------------------------------

  @Post('analyze')
  @UseGuards(AIRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Analyze canvas screenshot with AI Vision',
    description:
      'Upload a base64 image of selected nodes for AI analysis and improvement suggestions.',
  })
  @ApiBody({ type: AnalyzeImageDto })
  @ApiResponse({ status: HttpStatus.OK, type: AnalyzeImageResponseDto })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid image or too large (max 5MB)',
  })
  @ApiResponse({ status: HttpStatus.PAYMENT_REQUIRED, description: 'Insufficient credits' })
  async analyzeImage(
    @CurrentUser('id') userId: string,
    @Body() dto: AnalyzeImageDto,
  ): Promise<AnalyzeImageResponseDto> {
    // Image size check (~5MB base64 ≈ 7M chars)
    if (dto.imageBase64.length > 7_000_000) {
      throw new BadRequestException('Image too large (max 5MB)');
    }

    // Credit check (vision = 8 credits)
    const visionCredits = 8;
    const hasCredits = await this.creditService.hasEnoughCredits(userId, visionCredits);
    if (!hasCredits) {
      throw new BusinessException(
        ErrorCode.CREDIT_INSUFFICIENT,
        'Insufficient credits for vision analysis',
        HttpStatus.PAYMENT_REQUIRED,
        {
          requiredCredits: visionCredits,
          currentBalance: await this.creditService.getBalance(userId),
        },
      );
    }

    // Try to find a provider with vision support
    const provider = this.aiService.getProviderWithVision();
    if (!provider?.analyzeImage) {
      throw new BadRequestException('No AI provider with vision capability is available');
    }

    const prompt = dto.prompt || '이 다이어그램을 분석하고 개선 제안을 해주세요.';
    const language = dto.language || 'ko';

    const result = await provider.analyzeImage(dto.imageBase64, prompt, language);

    // Deduct credits
    await this.creditService.deductCredits(userId, visionCredits, 'AI Vision analysis', {
      source: 'ai_vision',
    });

    return {
      description: result.description,
      suggestions: result.suggestions,
      detectedElements: result.detectedElements,
      creditsUsed: visionCredits,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Build conversation prompt from chat history and context
   */
  private buildConversationPrompt(dto: ChatGenerateDto): string {
    const parts: string[] = [];
    const mode = dto.mode ?? 'expand';

    // #79: Mode-specific system instructions
    if (mode === 'sort') {
      parts.push('[MODE: SORT — Rearrange node positions only]');
      parts.push('You MUST return ONLY a JSON array of node position updates:');
      parts.push('[{"id":"node-id","x":100,"y":200}, ...]');
      parts.push('Do NOT create new nodes or edges. Only reposition existing nodes.');
      parts.push('Consider diagram type, readability, and visual hierarchy.');
      parts.push('');
    } else if (mode === 'chat') {
      parts.push('[MODE: CHAT — Text response only, no canvas changes]');
      parts.push('Respond conversationally. Do NOT output JSON or canvas operations.');
      parts.push(
        'Help the user think through their diagram: answer questions, suggest improvements, brainstorm ideas.',
      );
      parts.push('');
    }

    // 선택된 노드 컨텍스트
    if (dto.selectedContext) {
      try {
        const ctx = JSON.parse(dto.selectedContext);
        const selectedIds = (ctx.selectedNodes || []).map((n: { id: string }) => n.id);

        parts.push('[Existing Canvas Context - Selected Nodes]');
        parts.push(dto.selectedContext);
        parts.push('');

        if (mode === 'expand') {
          // #97 Bug3: Explicit position-based expansion instructions
          const positions = (ctx.selectedNodes || []).map(
            (n: { id: string; position?: { x: number; y: number } }) =>
              `${n.id} at (${n.position?.x ?? 0}, ${n.position?.y ?? 0})`,
          );
          parts.push('[IMPORTANT: EXPAND Rules — Extend from selected nodes]');
          parts.push(`- Selected node positions: ${positions.join(', ')}`);
          parts.push(
            `- You MUST create edges FROM these selected nodes (IDs: ${selectedIds.join(', ')}) TO your new nodes.`,
          );
          parts.push(
            '- New node positions MUST be near the selected nodes: offset x by +200~300, keep y similar.',
          );
          parts.push('- Do NOT create a standalone diagram. EXTEND the existing structure.');
          parts.push(
            '- For each new node, include at least one edge connecting it to a selected node.',
          );
          parts.push('');
        } else if (mode === 'new' || mode === 'modify') {
          parts.push('[IMPORTANT: Extension Rules]');
          parts.push(
            `- You MUST create edges that connect your new nodes TO the existing selected nodes (IDs: ${selectedIds.join(', ')}).`,
          );
          parts.push(
            '- Place new nodes near the selected nodes using their positions as reference.',
          );
          parts.push(
            '- Do NOT create a completely separate diagram. Extend the existing structure.',
          );
          parts.push('');
        }
      } catch {
        parts.push(`[Selected Canvas Context]\n${dto.selectedContext}\n`);
      }
    }

    // 대화 히스토리 (최근 10개만)
    if (dto.history?.length) {
      parts.push('[Conversation History]');
      for (const msg of dto.history.slice(-10)) {
        parts.push(`${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`);
      }
      parts.push('');
    }

    // 현재 메시지
    parts.push(`[Current Request]\n${dto.message}`);

    return parts.join('\n');
  }
}
