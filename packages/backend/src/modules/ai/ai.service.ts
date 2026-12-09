/**
 * AI Service
 *
 * Main service coordinating AI-powered canvas generation.
 * Manages providers, credits, and generation workflow.
 */

import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
  Optional,
  Inject,
} from '@nestjs/common';
import {
  LLMProvider,
  GenerateOptions,
  GenerateChunk,
  GenerateChunkType,
  CreditEstimate,
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
  CompleteChunkData,
  ModelTier,
} from './providers';
import { ClaudeProvider } from './providers/claude.provider';
import { OpenAIProvider } from './providers/openai.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { LayoutService, LayoutAlgorithmName } from './layout';
import { MermaidConverterService } from './services/mermaid-converter.service';
import { PromptService } from './prompts';
import { CanvasNode, CanvasEdge } from '../../entities';
import { isCanvasNode, isCanvasEdge } from '../../common/guards/type-guards';
import { ConfigService } from '@nestjs/config';
import { CreditService } from '../credit/credit.service';
import { SubscriptionStatus } from '../../entities/subscription.entity';
import { RedisConfigService } from '../../common/config/redis.config';
import { AiCostCalculator } from './services/ai-cost-calculator.service';
import { OpenAIProxyCircuitBreakerService } from './services/openai-proxy-circuit-breaker.service';
import { hashUserInput } from '../../common/utils/logger-mask.util';
import {
  AI_CANVAS_REPOSITORY,
  AI_SUBSCRIPTION_REPOSITORY,
  IAiCanvasRepository,
  IAiSubscriptionRepository,
} from './repositories';

/**
 * Generation request DTO
 */
export interface GenerateCanvasRequest {
  /** Text prompt describing the desired canvas */
  prompt: string;

  /** Type of diagram to generate */
  diagramType: DiagramType;

  /** Visual style */
  style?: DiagramStyle | undefined;

  /** Output language */
  language?: DiagramLanguage | undefined;

  /** Maximum nodes to generate */
  maxNodes?: number | undefined;

  /** Additional context */
  context?: string | undefined;

  /** Canvas to extend (for continuation) */
  canvasId?: string | undefined;

  /** Whether to apply layout after generation */
  applyLayout?: boolean | undefined;

  /** Specific layout algorithm to use */
  layoutAlgorithm?: LayoutAlgorithmName | undefined;

  /** AbortSignal for cancellation support */
  signal?: AbortSignal | undefined;

  /** Pre-calculated credit amount (from controller's additive formula) */
  estimatedCredits?: number | undefined;

  /**
   * Model tier override for AI generation.
   * If not provided, the tier is automatically selected based on diagram
   * complexity (maxNodes) and diagram type.
   */
  modelTier?: ModelTier | undefined;

  /**
   * Preferred AI provider ('anthropic' | 'openai' | 'gemini').
   * When combined with byokApiKey, a dynamic provider instance is created.
   */
  provider?: string | undefined;

  /**
   * Specific model ID override (e.g. 'gpt-4o', 'gemini-1.5-pro').
   * Only used when byokApiKey is also provided.
   */
  model?: string | undefined;

  /**
   * Decrypted BYOK API key injected by the task service.
   * When present, credits are NOT deducted and a dynamic provider is created.
   */
  byokApiKey?: string | undefined;

  /**
   * #64: Output format — 'json' (default) or 'mermaid' (intermediate format).
   * When 'mermaid', the AI generates Mermaid syntax which is then parsed to canvas JSON.
   * Falls back to JSON on parse failure.
   */
  outputFormat?: 'json' | 'mermaid' | undefined;
}

/**
 * Generation result
 */
export interface GenerateCanvasResult {
  /** Generated nodes */
  nodes: CanvasNode[];

  /** Generated edges */
  edges: CanvasEdge[];

  /** Summary of the generation */
  summary: string;

  /** Credits used */
  creditsUsed: number;

  /** Provider used */
  provider: string;

  /** Generation metadata */
  metadata: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    durationMs: number;
    layoutApplied: boolean;
    layoutAlgorithm?: string | undefined;
    /** #948: Model ID used (e.g. "claude-sonnet-4-20250514") */
    modelId?: string | undefined;
    /** #948: Provider name (e.g. "claude", "openai", "gemini") */
    providerName?: string | undefined;
  };
}

/**
 * Provider health status
 */
export interface ProviderStatus {
  name: string;
  displayName: string;
  isAvailable: boolean;
  isHealthy: boolean;
  latencyMs?: number | undefined;
  errorMessage?: string | undefined;
}

/**
 * AI Service
 *
 * Coordinates AI canvas generation with:
 * - Operator-configured LLM providers
 * - Credit management
 * - Layout application
 * - History tracking
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly providers: Map<string, LLMProvider>;

  constructor(
    @Inject(AI_CANVAS_REPOSITORY)
    private readonly canvasRepository: IAiCanvasRepository,
    @Inject(AI_SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: IAiSubscriptionRepository,
    private readonly claudeProvider: ClaudeProvider,
    private readonly openaiProvider: OpenAIProvider,
    @Optional() private readonly geminiProvider: GeminiProvider,
    private readonly layoutService: LayoutService,
    private readonly promptService: PromptService,
    private readonly creditService: CreditService,
    private readonly configService: ConfigService,
    private readonly redisConfigService: RedisConfigService,
    private readonly costCalculator: AiCostCalculator,
    @Optional() private readonly mermaidConverter: MermaidConverterService,
    @Optional() _proxyCircuitBreaker: OpenAIProxyCircuitBreakerService,
  ) {
    this.providers = new Map<string, LLMProvider>();
    this.providers.set('openai', this.openaiProvider);
    this.providers.set('claude', this.claudeProvider);

    // GeminiProvider is optional — not registered in test environments without mock
    if (this.geminiProvider) {
      this.providers.set('gemini', this.geminiProvider);
    }

    this.logger.log('AI Service initialized');
    this.logProviderStatus();
  }

  /**
   * Log the status of all providers
   */
  private logProviderStatus(): void {
    this.providers.forEach((provider, name) => {
      this.logger.log(`Provider ${name}: ${provider.isAvailable ? 'available' : 'not configured'}`);
    });
  }

  /**
   * Get status of all providers
   */
  async getProviderStatus(): Promise<ProviderStatus[]> {
    const statuses: ProviderStatus[] = [];

    for (const [name, provider] of this.providers) {
      const health = await provider.checkHealth();
      statuses.push({
        name,
        displayName: provider.displayName,
        isAvailable: provider.isAvailable,
        isHealthy: health.isHealthy,
        latencyMs: health.latencyMs,
        errorMessage: health.errorMessage,
      });
    }

    return statuses;
  }

  /**
   * Estimate credits for a generation request
   */
  estimateCredits(request: GenerateCanvasRequest): CreditEstimate {
    const provider = this.selectProvider();
    const options = this.buildGenerateOptions(request);

    return provider.estimateCredits(request.prompt, options);
  }

  /**
   * Generate canvas with streaming support
   *
   * A failed user-key request never moves to a different provider.
   *
   * @param userId - User ID for credit management
   * @param request - Generation request
   * @yields GenerateChunk - Streaming chunks of generated content
   */
  async *generateCanvas(
    userId: string,
    request: GenerateCanvasRequest,
  ): AsyncGenerator<GenerateChunk> {
    // Validate request once, before any provider selection
    this.validateRequest(request);

    // #64: If mermaid format requested for flowchart/sequence, modify prompt
    if (request.outputFormat === 'mermaid' && this.isMermaidSupported(request.diagramType)) {
      request = {
        ...request,
        prompt: `${request.prompt}\n\n[OUTPUT FORMAT: Generate Mermaid syntax (not JSON). Use standard Mermaid flowchart or sequenceDiagram syntax.]`,
      };
      this.logger.debug('Mermaid output format requested — prompt modified');
    }

    if (request.byokApiKey) {
      if (!request.provider) throw new InternalServerErrorException('Choose a provider for the supplied AI key');
      yield* this.runGeneration(this.createDynamicProvider(request.provider, request.byokApiKey, request.model), request, userId);
      return;
    }

    const provider = this.selectProvider(request.provider);
    this.logger.log(
      `[${userId}] generateCanvas: provider=${provider.name} prompt=${hashUserInput(request.prompt)} diagramType=${request.diagramType}`,
    );
    yield* this.runGeneration(provider, request, userId);
  }

  /**
   * Core generation logic, shared between BYOK and system provider paths.
   *
   * Extracted to eliminate duplication: both `generateCanvas` call paths
   * (BYOK and system) converge here.
   */
  private async *runGeneration(
    provider: LLMProvider,
    request: GenerateCanvasRequest,
    userId: string,
  ): AsyncGenerator<GenerateChunk> {
    const startTime = Date.now();
    this.logger.debug(`Starting canvas generation for user ${userId}`);

    // Resolve model tier: use user-supplied value or auto-select based on complexity
    const modelTier: ModelTier = request.modelTier ?? this.selectModelTier(request);
    this.logger.debug(`Using model tier: ${modelTier}`);
    this.logger.debug(`Using provider: ${provider.name}${request.byokApiKey ? ' (BYOK)' : ''}`);

    // Build options (includes resolved modelTier)
    const options = await this.buildGenerateOptionsWithExisting({ ...request, modelTier });

    // Track generated content
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];

    let creditsUsed = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let detectedType: string | undefined;

    try {
      // Stream generation — buffer the COMPLETE chunk so layout can be applied
      // before it is yielded to the caller (#1140).
      let deferredComplete: GenerateChunk | null = null;

      for await (const chunk of provider.generateCanvas(request.prompt, options)) {
        // Track nodes and edges
        if (
          chunk.type === GenerateChunkType.NODE &&
          typeof chunk.data === 'object' &&
          chunk.data !== null &&
          'node' in chunk.data &&
          isCanvasNode(chunk.data.node)
        ) {
          nodes.push(chunk.data.node);
          // #1149: Do NOT yield NODE chunks here — layout-adjusted batch is emitted below.
        } else if (
          chunk.type === GenerateChunkType.EDGE &&
          typeof chunk.data === 'object' &&
          chunk.data !== null &&
          'edge' in chunk.data &&
          isCanvasEdge(chunk.data.edge)
        ) {
          edges.push(chunk.data.edge);
          yield chunk;
        } else if (
          chunk.type === GenerateChunkType.COMPLETE &&
          typeof chunk.data === 'object' &&
          chunk.data !== null &&
          'summary' in chunk.data &&
          'tokensUsed' in chunk.data
        ) {
          const completeData = chunk.data as CompleteChunkData;
          inputTokens = completeData.tokensUsed.inputTokens;
          outputTokens = completeData.tokensUsed.outputTokens;
          detectedType = completeData.detectedType;
          // Defer — yield after layout is applied below
          deferredComplete = chunk;
        } else {
          // THINKING, PROGRESS, ERROR — pass through immediately
          yield chunk;
        }
      }

      // #1140: Apply layout to collected nodes before yielding COMPLETE.
      // Mirrors the sync path (generateCanvasSync lines 535-555).
      if (request.applyLayout !== false && nodes.length > 0) {
        const effectiveDiagramType =
          request.diagramType === DiagramType.AUTO
            ? ((detectedType as DiagramType | undefined) ?? DiagramType.FLOWCHART)
            : request.diagramType;

        const layoutResult = this.layoutService.applyLayoutForDiagramType(
          nodes,
          edges,
          effectiveDiagramType,
        );

        // Yield updated NODE chunks so the client receives layout-applied positions
        for (const node of layoutResult.nodes) {
          yield {
            type: GenerateChunkType.NODE,
            data: { type: 'node', node },
            timestamp: new Date(),
          };
        }

        this.logger.debug(
          `Layout applied in streaming path: algo=${layoutResult.metadata.algorithm}, ` +
            `nodes=${layoutResult.nodes.length}`,
        );
      }

      // Now yield the deferred COMPLETE chunk
      if (deferredComplete) {
        yield deferredComplete;
      }

      // Deduct credits using pre-calculated estimate (matches what user was shown)
      // Falls back to token-based calculation if no estimate provided.
      // BYOK users supply their own API key — skip credit deduction entirely.
      if (request.byokApiKey) {
        creditsUsed = 0;
        this.logger.debug(`BYOK generation: skipping credit deduction for user ${userId}`);
      } else {
        const resolvedTier: ModelTier = request.modelTier ?? this.selectModelTier(request);
        creditsUsed =
          request.estimatedCredits ??
          this.costCalculator.calculateCredits(
            inputTokens,
            outputTokens,
            request.diagramType,
            resolvedTier,
          );
        await this.deductCredits(userId, creditsUsed);
      }

      // Log completion
      const duration = Date.now() - startTime;
      this.logger.log(
        `Canvas generation complete: ${nodes.length} nodes, ${edges.length} edges, ${creditsUsed} credits, ${duration}ms`,
      );
    } catch (error) {
      // Hardened diagnostics — error may be plain object/null/undefined that loses info via default logger.
      const errCtor =
        (error as { constructor?: { name?: string } })?.constructor?.name ?? typeof error;
      const errKeys =
        error && typeof error === 'object' ? Object.keys(error as object).join(',') : '(none)';
      let errSerialized = '';
      try {
        errSerialized = JSON.stringify(
          error,
          Object.getOwnPropertyNames(error && typeof error === 'object' ? (error as object) : {}),
        ).slice(0, 1500);
      } catch {
        errSerialized = String(error).slice(0, 1500);
      }
      this.logger.error(
        `Error during canvas generation: ctor=${errCtor} keys=[${errKeys}] payload=${errSerialized}`,
        error instanceof Error ? error.stack : undefined,
      );

      // #243: Sanitize error message — never expose internal error details to the user
      const userMessage = this.toUserFriendlyError(error);

      // Yield error chunk
      yield {
        type: GenerateChunkType.ERROR,
        data: {
          type: 'error',
          code: 'GENERATION_ERROR',
          message: userMessage,
          recoverable: false,
        },
        timestamp: new Date(),
      };
    }
  }

  /**
   * #243: Convert internal errors to user-friendly messages.
   * Internal error details (API keys, stack traces, provider messages) must not reach the client.
   */
  private toUserFriendlyError(error: unknown): string {
    // Extract a message string even when the throw is a plain object (e.g. SDK errors that
    // do not extend Error). Falls back to JSON serialization so keyword matching can fire.
    let msg = '';
    if (error instanceof Error) {
      msg = error.message;
    } else if (typeof error === 'string') {
      msg = error;
    } else if (error && typeof error === 'object') {
      const e = error as {
        message?: unknown;
        error?: { message?: unknown };
        statusText?: unknown;
        code?: unknown;
      };
      msg = String(e.message ?? e.error?.message ?? e.statusText ?? e.code ?? '');
      if (!msg) {
        try {
          msg = JSON.stringify(error);
        } catch {
          msg = '';
        }
      }
    }
    msg = msg.toLowerCase();

    if (msg.includes('rate limit') || msg.includes('ratelimit') || msg.includes('429')) {
      return 'AI 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (msg.includes('timeout') || msg.includes('timed out')) {
      return 'AI 응답 시간이 초과되었습니다. 다시 시도해 주세요.';
    }
    if (msg.includes('insufficient') || msg.includes('credit')) {
      return '크레딧이 부족합니다. 크레딧을 충전 후 다시 시도해 주세요.';
    }
    if (msg.includes('overload') || msg.includes('529') || msg.includes('unavailable')) {
      return 'AI 서비스가 잠시 과부하 상태입니다. 잠시 후 다시 시도해 주세요.';
    }
    return 'AI 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }

  /**
   * Generate canvas without streaming (returns complete result)
   */
  async generateCanvasSync(
    userId: string,
    request: GenerateCanvasRequest,
  ): Promise<GenerateCanvasResult> {
    const startTime = Date.now();
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];
    let summary = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let detectedType: string | undefined;
    let resultModelId: string | undefined;
    let resultProviderName: string | undefined;
    const provider = 'claude';

    // Collect all chunks
    for await (const chunk of this.generateCanvas(userId, request)) {
      if (
        chunk.type === GenerateChunkType.NODE &&
        typeof chunk.data === 'object' &&
        chunk.data !== null &&
        'node' in chunk.data &&
        isCanvasNode(chunk.data.node)
      ) {
        nodes.push(chunk.data.node);
      } else if (
        chunk.type === GenerateChunkType.EDGE &&
        typeof chunk.data === 'object' &&
        chunk.data !== null &&
        'edge' in chunk.data &&
        isCanvasEdge(chunk.data.edge)
      ) {
        edges.push(chunk.data.edge);
      } else if (
        chunk.type === GenerateChunkType.COMPLETE &&
        typeof chunk.data === 'object' &&
        chunk.data !== null &&
        'summary' in chunk.data &&
        'tokensUsed' in chunk.data
      ) {
        const completeData = chunk.data as CompleteChunkData;
        summary = completeData.summary;
        inputTokens = completeData.tokensUsed.inputTokens;
        outputTokens = completeData.tokensUsed.outputTokens;
        detectedType = completeData.detectedType;
        resultModelId = completeData.modelId;
        resultProviderName = completeData.providerName;
      } else if (
        chunk.type === GenerateChunkType.ERROR &&
        typeof chunk.data === 'object' &&
        chunk.data !== null &&
        'message' in chunk.data &&
        typeof chunk.data.message === 'string'
      ) {
        throw new InternalServerErrorException(chunk.data.message);
      }
    }

    const syncTier: ModelTier = request.modelTier ?? this.selectModelTier(request);
    const creditsUsed =
      request.estimatedCredits ??
      this.costCalculator.calculateCredits(
        inputTokens,
        outputTokens,
        request.diagramType,
        syncTier,
      );
    const layoutApplied = request.applyLayout !== false && nodes.length > 0;
    let layoutAlgorithm: string | undefined;

    // For AUTO mode, resolve the effective diagram type from the AI's detectedType.
    // If the AI did not provide one, fall back to FLOWCHART as default.
    const effectiveDiagramType =
      request.diagramType === DiagramType.AUTO
        ? ((detectedType as DiagramType | undefined) ?? DiagramType.FLOWCHART)
        : request.diagramType;

    // Apply layout to collected nodes (generateCanvas yields pre-layout nodes via NODE chunks)
    if (layoutApplied) {
      const layoutResult = this.layoutService.applyLayoutForDiagramType(
        nodes,
        edges,
        effectiveDiagramType,
      );
      nodes.length = 0;
      nodes.push(...layoutResult.nodes);
      layoutAlgorithm = layoutResult.metadata.algorithm;
    }

    return {
      nodes,
      edges,
      summary,
      creditsUsed,
      provider,
      metadata: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        durationMs: Date.now() - startTime,
        layoutApplied,
        layoutAlgorithm,
        modelId: resultModelId,
        providerName: resultProviderName,
      },
    };
  }

  /**
   * Get available diagram types
   */
  /** #64: Check if diagram type supports Mermaid intermediate format */
  private isMermaidSupported(diagramType: DiagramType): boolean {
    return diagramType === DiagramType.FLOWCHART || diagramType === DiagramType.SEQUENCE;
  }

  getDiagramTypes(): { type: DiagramType; name: string; description: string }[] {
    return this.promptService.getDiagramTypes();
  }

  /**
   * #63: Get the first available provider with vision (analyzeImage) support.
   */
  getProviderWithVision(): LLMProvider | null {
    for (const provider of this.providers.values()) {
      if (provider.isAvailable && typeof provider.analyzeImage === 'function') {
        return provider;
      }
    }
    return null;
  }

  /**
   * Get available styles
   */
  getStyles(): { style: DiagramStyle; name: string; description: string }[] {
    return this.promptService.getStyles();
  }

  /**
   * Get available languages
   */
  getLanguages(): { language: DiagramLanguage; name: string; nativeName: string }[] {
    return this.promptService.getLanguages();
  }

  /**
   * Get available layout algorithms
   */
  getLayoutAlgorithms(): { name: string; displayName: string; description: string }[] {
    return this.layoutService.getAvailableAlgorithms();
  }

  /**
   * Validate generation request
   */
  private validateRequest(request: GenerateCanvasRequest): void {
    if (!request.prompt || request.prompt.trim().length === 0) {
      throw new BadRequestException('Prompt is required');
    }

    if (!Object.values(DiagramType).includes(request.diagramType)) {
      throw new BadRequestException(`Invalid diagram type: ${request.diagramType}`);
    }

    if (request.style && !Object.values(DiagramStyle).includes(request.style)) {
      throw new BadRequestException(`Invalid style: ${request.style}`);
    }

    if (request.language && !Object.values(DiagramLanguage).includes(request.language)) {
      throw new BadRequestException(`Invalid language: ${request.language}`);
    }

    if (request.maxNodes !== undefined && (request.maxNodes < 1 || request.maxNodes > 100)) {
      throw new BadRequestException('maxNodes must be between 1 and 100');
    }
  }

  /**
   * Deduct credits from user account via CreditService (ensures transaction logging).
   */
  private async deductCredits(userId: string, credits: number, taskId?: string): Promise<void> {
    await this.creditService.deductCredits(userId, credits, 'AI generation', {
      taskId,
      source: 'ai_generation',
    });

    this.logger.debug(`Deducted ${credits} credits from user ${userId} via CreditService`);
  }

  /**
   * Get user's monthly AI usage vs plan cap.
   * Request count from Redis, plan info from subscription.
   * Used by GET /ai/usage endpoint.
   */
  async getMonthlyUsage(userId: string): Promise<{
    planType: string;
    monthlyRequestLimit: number | null;
    requestsUsedThisMonth: number;
    requestsRemaining: number | null;
    usagePercent: number;
    isOverCap: boolean;
    resetDate: string;
    upgradeUrl: string;
    purchaseCreditsUrl: string;
  }> {
    const subscription = await this.subscriptionRepository.findOne({
      where: { userId, status: SubscriptionStatus.ACTIVE },
      relations: ['plan'],
      order: { createdAt: 'DESC' },
    });

    const planType = subscription?.plan?.type ?? 'free';

    // Enterprise: no cap
    const isUnlimited = planType === 'enterprise';
    const monthlyCap = isUnlimited
      ? null
      : planType === 'free'
        ? (this.configService.get<number>('FREE_AI_MONTHLY_CAP') ?? 3)
        : (this.configService.get<number>('ai.proMonthlyCap') ?? 50);

    // Fetch Redis counter
    const now = new Date();
    const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const redisKey = `ai:usage:${userId}:${monthKey}`;

    let requestsUsed = 0;
    try {
      const redis = this.redisConfigService.getClient();
      const val = await redis.get(redisKey);
      requestsUsed = val ? parseInt(val, 10) : 0;
    } catch (e) {
      this.logger.warn(`Redis unavailable for usage fetch: ${(e as Error).message}`);
    }

    const requestsRemaining = monthlyCap !== null ? Math.max(0, monthlyCap - requestsUsed) : null;
    const usagePercent =
      monthlyCap !== null && monthlyCap > 0
        ? Math.min(100, Math.round((requestsUsed / monthlyCap) * 100))
        : 0;

    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const resetDate = nextMonth.toISOString().split('T')[0] ?? nextMonth.toISOString();

    return {
      planType,
      monthlyRequestLimit: monthlyCap,
      requestsUsedThisMonth: requestsUsed,
      requestsRemaining,
      usagePercent,
      isOverCap: monthlyCap !== null && requestsUsed >= monthlyCap,
      resetDate,
      upgradeUrl: '/settings/billing',
      purchaseCreditsUrl: '/settings/credits/purchase',
    };
  }

  /**
   * Resolve an explicitly requested/default provider or the only configured endpoint
   */
  private selectProvider(requested?: string): LLMProvider {
    const selection = requested ?? this.configService.get<string>('AI_DEFAULT_PROVIDER')?.trim();
    if (selection) {
      const configured = this.providers.get(selection === 'anthropic' ? 'claude' : selection);
      if (configured?.isAvailable) return configured;
      throw new InternalServerErrorException('The selected AI provider has no configured endpoint and key');
    }

    const available = [...this.providers.values()].filter(provider => provider.isAvailable);
    if (available.length === 1 && available[0]) return available[0];
    throw new InternalServerErrorException('Configure one AI endpoint and key, or select an AI_DEFAULT_PROVIDER');
  }

  /**
   * Create a dynamic (per-request) provider instance for BYOK usage.
   *
   * These instances are NOT registered with NestJS DI — they are created
   * on-demand with the user's decrypted API key and discarded after the request.
   * The system singleton providers (injected via constructor) are left untouched.
   */
  private createDynamicProvider(provider: string, apiKey: string, model?: string): LLMProvider {
    let configured: LLMProvider;
    switch (provider) {
      case 'anthropic': configured = new ClaudeProvider(this.configService, apiKey, model); break;
      case 'openai': configured = new OpenAIProvider(this.configService, apiKey, model); break;
      case 'gemini': configured = new GeminiProvider(this.configService, apiKey, model); break;
      default: throw new InternalServerErrorException('Unknown AI provider for the supplied key');
    }
    if (!configured.isAvailable) {
      throw new InternalServerErrorException('The selected user-key AI endpoint is not configured');
    }
    return configured;
  }

  /**
   * Build generation options from request
   */
  private buildGenerateOptions(request: GenerateCanvasRequest): GenerateOptions {
    return {
      diagramType: request.diagramType,
      style: request.style,
      language: request.language,
      maxNodes: request.maxNodes,
      context: request.context,
      signal: request.signal,
      modelTier: request.modelTier,
    };
  }

  /**
   * Build generation options with existing canvas content
   */
  private async buildGenerateOptionsWithExisting(
    request: GenerateCanvasRequest,
  ): Promise<GenerateOptions> {
    const options = this.buildGenerateOptions(request);

    // If extending an existing canvas, include its content
    if (request.canvasId) {
      const canvas = await this.canvasRepository.findOne({
        where: { id: request.canvasId },
        select: { nodes: true, edges: true },
      });

      if (canvas) {
        options.existingNodes = canvas.nodes;
        options.existingEdges = canvas.edges;

        // Serialize the existing canvas structure into a compact text description
        // so the LLM understands the current state and can extend it meaningfully.
        const serialized = this.serializeCanvasForContext(canvas.nodes, canvas.edges);
        options.context = options.context ? `${options.context}\n\n${serialized}` : serialized;
      }
    }

    return options;
  }

  /**
   * Serialize existing canvas nodes and edges into a compact text format
   * suitable for inclusion in an AI prompt as context.
   *
   * Token budget: if the resulting text exceeds maxChars, nodes are sorted by
   * connection count (descending) and only the top 30 are included. Edges
   * referencing excluded nodes are omitted, and a summary line is appended.
   * (#948: expanded from 15→30 nodes / 2000→4000 chars; modern models have 200K+ context)
   */
  private serializeCanvasForContext(
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    maxChars: number = 4000,
  ): string {
    if (nodes.length === 0) {
      return '';
    }

    // Build a connection-count map for importance ordering
    const connectionCount = new Map<string, number>();
    for (const node of nodes) {
      connectionCount.set(node.id, 0);
    }
    for (const edge of edges) {
      connectionCount.set(edge.fromNode, (connectionCount.get(edge.fromNode) ?? 0) + 1);
      connectionCount.set(edge.toNode, (connectionCount.get(edge.toNode) ?? 0) + 1);
    }

    // Sort nodes by connection count descending (most-connected first)
    const sortedNodes = [...nodes].sort(
      (a, b) => (connectionCount.get(b.id) ?? 0) - (connectionCount.get(a.id) ?? 0),
    );

    const buildLines = (includedNodes: CanvasNode[], truncated: number): string => {
      const includedIds = new Set(includedNodes.map(n => n.id));

      // Build an adjacency list for included nodes (outgoing edges only)
      const outgoing = new Map<string, CanvasEdge[]>();
      for (const node of includedNodes) {
        outgoing.set(node.id, []);
      }
      for (const edge of edges) {
        if (includedIds.has(edge.fromNode) && includedIds.has(edge.toNode)) {
          outgoing.get(edge.fromNode)!.push(edge);
        }
      }

      const lines: string[] = ['Existing canvas structure:'];
      for (const node of includedNodes) {
        // Node header: id, type, content, optional color
        const content = node.text ?? node.label ?? node.url ?? node.file ?? '';
        const colorPart = node.color ? ` [color:${node.color}]` : '';
        lines.push(`- Node "${node.id}" (${node.type}): "${content}"${colorPart}`);

        // Outgoing connections
        for (const edge of outgoing.get(node.id) ?? []) {
          const labelPart = edge.label ? ` via "${edge.label}"` : '';
          lines.push(`  → connected to "${edge.toNode}"${labelPart}`);
        }
      }

      if (truncated > 0) {
        lines.push(`... and ${truncated} more nodes`);
      }

      return lines.join('\n');
    };

    // First attempt: all nodes
    let result = buildLines(sortedNodes, 0);
    if (result.length <= maxChars) {
      return result;
    }

    // Truncate to top 30 nodes — modern models support 200K+ context
    const MAX_NODES = 30;
    const topNodes = sortedNodes.slice(0, MAX_NODES);
    const omitted = sortedNodes.length - MAX_NODES;
    result = buildLines(topNodes, omitted);

    // If still over budget (very long labels), hard-truncate with ellipsis
    if (result.length > maxChars) {
      result = result.substring(0, maxChars - 3) + '...';
    }

    return result;
  }

  /**
   * Select model tier for AI canvas generation.
   *
   * 2026-04-25 신범 결정(#1139): 모든 Generate 요청은 premium tier 고정.
   * 스크립트 전체를 한 번에 읽어야 하므로 fast/standard로는 출력 품질이 부족함.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private selectModelTier(_request: GenerateCanvasRequest): ModelTier {
    return 'premium';
  }

  /**
   * Recommend a diagram type for the given prompt (2-pass approach).
   *
   * Sends a short prompt to Claude (haiku tier) and returns the recommended
   * diagram type, a confidence score, and reasoning. Deducts 1 credit.
   */
  async recommendDiagramType(
    userId: string,
    prompt: string,
  ): Promise<{ recommendedType: string; confidence: number; reasoning: string }> {
    const provider = this.selectProvider();

    const systemPrompt = `You are a diagram type classifier. Given a user's prompt, respond ONLY with valid JSON in this exact format (no markdown, no extra text):
{"recommendedType":"<type>","confidence":<0.0-1.0>,"reasoning":"<brief reason>"}

Available types: mindmap, flowchart, architecture, timeline, orgchart, sequence, erd, wireframe, process.

Selection rules:
- "flow", "process", "steps" → flowchart
- "brainstorm", "ideas", "topics" → mindmap
- "system", "layers", "components" → architecture
- "timeline", "history", "dates" → timeline
- "organization", "team", "hierarchy" → orgchart
- "sequence", "API", "messages" → sequence
- "database", "entity", "table" → erd
- "UI", "wireframe", "page layout" → wireframe
- "swimlane", "roles", "departments" → process
- Default: flowchart`;

    // Use a lightweight model (fast tier / haiku) for this cheap classification call
    const classifyOptions: GenerateOptions = {
      diagramType: DiagramType.FLOWCHART, // placeholder — not used for classification
      modelTier: 'fast',
      maxNodes: 5,
    };

    let rawResponse = '';
    let generationSucceeded = false;
    try {
      for await (const chunk of provider.generateCanvas(
        `Classify this prompt and respond with JSON only: "${prompt}"`,
        { ...classifyOptions, context: systemPrompt },
      )) {
        if (
          chunk.type === GenerateChunkType.COMPLETE &&
          typeof chunk.data === 'object' &&
          chunk.data !== null &&
          'summary' in chunk.data
        ) {
          rawResponse = (chunk.data as CompleteChunkData).summary;
          generationSucceeded = true;
        }
      }
    } catch (e) {
      // #366: Do not deduct credits when streaming fails entirely — no LLM call succeeded
      this.logger.warn(`recommendDiagramType generation error: ${(e as Error).message}`);
      return { recommendedType: 'flowchart', confidence: 0.5, reasoning: 'Default recommendation' };
    }

    // Deduct 1 credit only when the generation actually completed
    if (generationSucceeded) {
      await this.deductCredits(userId, 1);
    }

    // Attempt to parse the JSON from the response
    try {
      const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          recommendedType?: string;
          confidence?: number;
          reasoning?: string;
        };
        const validTypes: string[] = Object.values(DiagramType).filter(t => t !== DiagramType.AUTO);
        const recommendedType =
          parsed.recommendedType && validTypes.includes(parsed.recommendedType)
            ? parsed.recommendedType
            : 'flowchart';
        return {
          recommendedType,
          confidence:
            typeof parsed.confidence === 'number'
              ? Math.min(1, Math.max(0, parsed.confidence))
              : 0.7,
          reasoning:
            typeof parsed.reasoning === 'string' ? parsed.reasoning : 'Based on prompt analysis',
        };
      }
    } catch (parseError) {
      this.logger.warn(`Failed to parse recommendDiagramType response: ${rawResponse}`);
    }

    // Fallback default
    return { recommendedType: 'flowchart', confidence: 0.5, reasoning: 'Default recommendation' };
  }

  // #508: Removed 4 deprecated delegation stubs (getBaseCost, getComplexityCost,
  // getStyleCost, calculateEstimatedTime) — callers already use AiCostCalculator directly.
}
