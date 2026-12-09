/**
 * OpenAI Provider
 *
 * Implements the LLM Provider interface for OpenAI's API.
 * Uses chat.completions.stream() for streaming canvas generation.
 * JSON parsing and validation are delegated to shared canvas-json.utils.
 */

import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
import OpenAI from 'openai';
import {
  BaseLLMProvider,
  GenerateOptions,
  GenerateChunk,
  ProviderHealth,
  TokenUsage,
  CreditEstimate,
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
  ModelTier,
} from './llm-provider.interface';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { CanvasJsonResponse, buildCompactSystemPrompt } from '../prompts/templates';
import {
  parseCanvasJson,
  validateAndCleanCanvas,
  convertJsonNode,
  convertJsonEdge,
} from './canvas-json.utils';
import { hashUserInput } from '../../../common/utils/logger-mask.util';

/** Detect any flavour of abort/cancellation error thrown by the OpenAI SDK or fetch. */
function isAbortError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError' || error.name === 'APIUserAbortError') return true;
  const msg = error.message.toLowerCase();
  return msg.includes('request was aborted') || msg.includes('signal was aborted') || msg.includes('abort');
}

/**
 * Delay utility for UI animations
 */
const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Progress emission interval in characters accumulated
 */
const PROGRESS_CHAR_INTERVAL = 500;

/**
 * Progress emission interval in milliseconds
 */
const PROGRESS_TIME_INTERVAL_MS = 500;

/**
 * OpenAI Provider implementation
 *
 * Extends BaseLLMProvider directly. JSON parsing/validation logic is shared
 * via canvas-json.utils (same logic as ClaudeProvider).
 */
/**
 * Default model IDs per tier (overridable via env).
 * OAuth proxy / self-hosted users can point these at newer model versions.
 */
const DEFAULT_MODELS: Record<ModelTier, string> = {
  fast: 'gpt-4o-mini',
  standard: 'gpt-4o',
  premium: 'gpt-4o',
};

@Injectable()
export class OpenAIProvider extends BaseLLMProvider {
  private readonly logger = new Logger(OpenAIProvider.name);
  private readonly client: OpenAI | null = null;

  /**
   * Resolved model IDs per tier (env-configurable, see OPENAI_MODEL_FAST / _STANDARD / _PREMIUM).
   * BYOK / dynamic callers can also pass a single model override via the constructor.
   */
  private readonly tierModels: Record<ModelTier, string>;
  /**
   * Fallback model ID used for BYOK / dynamic callers that supply a single model string.
   * Also used when options.modelTier is not provided.
   */
  private readonly defaultModelId: string;
  /** True when the caller explicitly passed a dynamicModel (BYOK single-model override). */
  private readonly isByokOverride: boolean;

  /**
   * Extra request-body params merged into every chat completion call.
   * Configured via OPENAI_EXTRA_BODY (JSON). Used e.g. to disable a reasoning
   * model's thinking mode on OpenAI-compatible proxies (litellm / llama.cpp),
   * which otherwise emit only `reasoning_content` and leave `content` empty:
   *   OPENAI_EXTRA_BODY={"chat_template_kwargs":{"enable_thinking":false}}
   * These non-standard keys are ignored by the official OpenAI API but honored
   * by compatible proxies, so it is safe to leave set across providers.
   */
  private readonly extraBody: Record<string, unknown>;

  readonly name = 'openai';
  readonly displayName = 'OpenAI GPT';

  /**
   * @param configService - NestJS ConfigService (injected via DI for singleton instance)
   * @param dynamicApiKey - Optional BYOK API key. When provided, overrides OPENAI_API_KEY.
   * @param dynamicModel  - Optional model ID override (BYOK). Overrides OPENAI_MODEL env var
   *                        and is used for all tiers when set.
   *
   * BYOK usage: `new OpenAIProvider(configService, byokKey, modelId)`
   * Singleton DI: injected by NestJS with only configService.
   */
  constructor(
    private readonly configService: ConfigService,
    @Optional() @Inject('DYNAMIC_API_KEY') dynamicApiKey?: string,
    @Optional() @Inject('DYNAMIC_MODEL') dynamicModel?: string,
    private readonly noProxy: boolean = false,
  ) {
    super();

    // OPENAI_EXTRA_BODY: optional JSON merged into every completion request.
    // e.g. {"chat_template_kwargs":{"enable_thinking":false}} to disable reasoning.
    const rawExtraBody = configService.get<string>('OPENAI_EXTRA_BODY');
    let parsedExtraBody: Record<string, unknown> = {};
    if (rawExtraBody?.trim()) {
      try {
        parsedExtraBody = JSON.parse(rawExtraBody) as Record<string, unknown>;
      } catch (e) {
        this.logger.warn(
          `Invalid OPENAI_EXTRA_BODY JSON — ignored: ${(e as Error).message}`,
        );
      }
    }
    this.extraBody = parsedExtraBody;

    const apiKey = dynamicApiKey ?? configService.get<string>('OPENAI_API_KEY');

    // Per-tier model mapping: env > legacy OPENAI_MODEL > hardcoded defaults
    const legacyModel = configService.get<string>('OPENAI_MODEL');
    this.tierModels = {
      fast: configService.get<string>('OPENAI_MODEL_FAST', legacyModel ?? DEFAULT_MODELS.fast),
      standard: configService.get<string>(
        'OPENAI_MODEL_STANDARD',
        legacyModel ?? DEFAULT_MODELS.standard,
      ),
      premium: configService.get<string>(
        'OPENAI_MODEL_PREMIUM',
        legacyModel ?? DEFAULT_MODELS.premium,
      ),
    };
    // Dynamic override (BYOK single-model) takes precedence over tier mapping
    this.isByokOverride = dynamicModel !== undefined;
    this.defaultModelId = dynamicModel ?? this.tierModels.standard;

    const baseURL = operatorEndpoint(configService.get<string>(dynamicApiKey ? 'OPENAI_BYOK_BASE_URL' : 'OPENAI_BASE_URL'));
    if (apiKey && baseURL && !noProxy) {
      this.client = new OpenAI({ apiKey, baseURL, timeout: 30_000, fetch: operatorFetch });
    } else {
      this.logger.debug('OpenAI provider needs its configured endpoint and API key');
    }
  }

  /**
   * Resolve model ID for the given tier.
   * When a dynamic (BYOK) model override was provided, it is used for all tiers.
   */
  private resolveModel(tier?: ModelTier): string {
    // BYOK path: constructor received an explicit dynamicModel → use it for all tiers.
    // Using isByokOverride (set to dynamicModel !== undefined) instead of a model-string
    // comparison, so a BYOK user who happens to specify the same model as the standard
    // tier still gets single-model behaviour.
    if (this.isByokOverride) {
      return this.defaultModelId;
    }
    return tier ? (this.tierModels[tier] ?? this.defaultModelId) : this.defaultModelId;
  }

  get isAvailable(): boolean {
    return this.client !== null;
  }

  /**
   * Generate canvas elements using OpenAI with streaming.
   *
   * Flow:
   *   1. Build system prompt and user message
   *   2. client.chat.completions.stream() — accumulate text, emit PROGRESS chunks
   *   3. After stream ends, extract final usage via finalChatCompletion()
   *   4. Parse accumulated JSON → parseCanvasJson / validateAndCleanCanvas
   *   5. Yield NODE/EDGE/COMPLETE chunks
   */
  async *generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk> {
    if (!this.client) {
      yield this.createErrorChunk(
        'PROVIDER_NOT_CONFIGURED',
        'OpenAI provider is not configured. Please set OPENAI_API_KEY.',
        false,
      );
      return;
    }

    const modelId = this.resolveModel(options.modelTier);
    const systemPrompt = buildCompactSystemPrompt(
      options.diagramType,
      options.style as DiagramStyle | undefined,
      options.language as DiagramLanguage | undefined,
      options.maxNodes,
    );
    const userMessage = this.buildUserMessage(prompt, options);
    const maxTokens = 8192;

    this.logger.log(
      `[openai] callApi start: model=${modelId} prompt=${hashUserInput(prompt)} maxNodes=${options.maxNodes ?? 15}`,
    );

    if (options.signal?.aborted) {
      yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
      return;
    }

    const maxNodes = options.maxNodes ?? 15;
    const estimatedTotalLength = maxNodes * 80 * 4 + 200;

    try {
      const stream = this.client.chat.completions.stream(
        {
          model: modelId,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          max_tokens: maxTokens,
          ...this.extraBody,
        } as Parameters<OpenAI['chat']['completions']['stream']>[0],
        { signal: options.signal },
      );

      let accumulatedText = '';
      let lastProgressLength = 0;
      let lastProgressTime = Date.now();
      let inputTokens = 0;
      let outputTokens = 0;

      // #1158: Wrap both the async iteration AND finalChatCompletion() in a
      // single try/catch. The OpenAI SDK ChatCompletionStream can throw
      // "missing finish_reason for choice 0" during iteration itself (not only
      // in finalChatCompletion) when the OAuth proxy (EvanZhouDev/openai-oauth)
      // emits finish_reason: null. On catch we preserve whatever text was
      // accumulated so far and skip finalChatCompletion (which would also throw).
      try {
        for await (const event of stream) {
          if (options.signal?.aborted) {
            this.logger.log('Generation cancelled during streaming');
            yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
            return;
          }

          const delta = event.choices?.[0]?.delta?.content;
          if (delta) {
            accumulatedText += delta;

            const charDelta = accumulatedText.length - lastProgressLength;
            const timeDelta = Date.now() - lastProgressTime;

            if (charDelta >= PROGRESS_CHAR_INTERVAL || timeDelta >= PROGRESS_TIME_INTERVAL_MS) {
              const estimatedProgress = Math.min(
                90,
                Math.floor((accumulatedText.length / estimatedTotalLength) * 100),
              );
              yield this.createProgressChunk(estimatedProgress, 100, 'Generating diagram...');
              lastProgressLength = accumulatedText.length;
              lastProgressTime = Date.now();
            }
          }
        }

        // Get final usage via finalChatCompletion().
        // #1157: OAuth proxy sets finish_reason: null → SDK throws here too.
        // Fallback to char-based estimation if it throws or usage is zero.
        try {
          const finalCompletion = await stream.finalChatCompletion();
          inputTokens = finalCompletion.usage?.prompt_tokens ?? 0;
          outputTokens = finalCompletion.usage?.completion_tokens ?? 0;
          if (outputTokens === 0 && accumulatedText.length > 0) {
            outputTokens = Math.ceil(accumulatedText.length / 4);
          }
        } catch (finalErr) {
          this.logger.warn(
            `[openai] finalChatCompletion() threw (null finish_reason from OAuth proxy): ${(finalErr as Error).message}`,
          );
          outputTokens = Math.ceil(accumulatedText.length / 4);
        }
      } catch (streamIterErr) {
        // Abort during streaming — exit immediately, do NOT attempt fallback.
        if (isAbortError(streamIterErr)) {
          this.logger.log('[openai] stream cancelled by client disconnect');
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }
        // #1158: SDK threw during for-await iteration (finish_reason: null mid-stream).
        // Partial accumulatedText is preserved — attempt to parse what we got.
        this.logger.warn(
          `[openai] stream iteration threw (null finish_reason from OAuth proxy): ${(streamIterErr as Error).message}. Accumulated ${accumulatedText.length} chars — attempting partial parse.`,
        );
        outputTokens = Math.ceil(accumulatedText.length / 4);
      }

      this.logger.debug(
        `Stream complete. Input: ${inputTokens}, Output: ${outputTokens} tokens. Accumulated: ${accumulatedText.length} chars`,
      );

      let canvas: CanvasJsonResponse | null = parseCanvasJson(accumulatedText);

      if (!canvas) {
        this.logger.warn(
          `[openai] callApi parse failed — retrying with non-streaming fallback (model=${modelId} chars=${accumulatedText.length})`,
        );
        canvas = await this.fallbackNonStreamingParse(
          modelId,
          systemPrompt,
          userMessage,
          maxTokens,
          options.signal,
        );
      }

      if (!canvas) {
        yield this.createErrorChunk(
          'PARSE_ERROR',
          'Failed to parse canvas JSON from AI response',
          true,
        );
        return;
      }

      const validationResult = validateAndCleanCanvas(canvas, options.diagramType);
      canvas = validationResult.canvas;

      if (validationResult.warnings.length > 0) {
        this.logger.warn(`Canvas validation warnings: ${validationResult.warnings.join(' | ')}`);
      }

      if (canvas.nodes.length === 0) {
        yield this.createErrorChunk(
          'VALIDATION_ERROR',
          'AI response contained no valid nodes',
          true,
        );
        return;
      }

      const nodes: CanvasNode[] = [];
      const edges: CanvasEdge[] = [];

      for (const jsonNode of canvas.nodes) {
        if (options.signal?.aborted) {
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }
        const node = convertJsonNode(jsonNode);
        nodes.push(node);
        yield this.createNodeChunk(node);
        await delay(10);
      }

      for (const jsonEdge of canvas.edges) {
        if (options.signal?.aborted) {
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }
        const edge = convertJsonEdge(jsonEdge, options.diagramType);
        edges.push(edge);
        yield this.createEdgeChunk(edge);
        await delay(10);
      }

      const tokensUsed: TokenUsage = {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      };

      const summaryWithWarnings =
        validationResult.warnings.length > 0
          ? `${canvas.summary || 'Canvas generation complete'} [warnings: ${validationResult.warnings.join('; ')}]`
          : canvas.summary || 'Canvas generation complete';

      yield this.createCompleteChunk(
        summaryWithWarnings,
        nodes.length,
        edges.length,
        tokensUsed,
        canvas.detectedType,
        modelId,
        this.name,
      );

      this.logger.log(
        `[openai] callApi success: model=${modelId} nodes=${nodes.length} edges=${edges.length} tokens=${tokensUsed.totalTokens}`,
      );
    } catch (error) {
      if (isAbortError(error)) {
        this.logger.log('[openai] callApi cancelled by user');
        yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
        return;
      }

      if (error instanceof OpenAI.APIError) {
        const isRateLimited = error.status === 429;
        if (isRateLimited) {
          this.logger.warn(`[openai] callApi rate-limited: status=429 model=${modelId}`);
        } else {
          this.logger.error(
            `[openai] callApi APIError: status=${error.status} model=${modelId} message=${error.message}`,
            error.stack,
          );
        }
        yield this.createErrorChunk(
          isRateLimited ? 'RATE_LIMITED' : 'API_ERROR',
          error.message,
          isRateLimited,
        );
      } else {
        this.logger.error(
          `[openai] callApi failed: model=${modelId}`,
          error instanceof Error ? error.stack : String(error),
        );
        yield this.createErrorChunk(
          'GENERATION_ERROR',
          error instanceof Error ? error.message : 'Unknown error occurred',
          false,
        );
      }
    }
  }

  /**
   * Fallback: one non-streaming API call used when streaming yields unparseable JSON.
   */
  private async fallbackNonStreamingParse(
    modelId: string,
    systemPrompt: string,
    userMessage: string,
    maxTokens: number,
    signal?: AbortSignal,
  ): Promise<CanvasJsonResponse | null> {
    if (signal?.aborted) {
      this.logger.debug('[openai] fallback skipped — signal already aborted');
      return null;
    }
    try {
      const response = await this.client!.chat.completions.create(
        {
          model: modelId,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          max_tokens: maxTokens,
          ...this.extraBody,
        } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
        { signal },
      );
      const content = response.choices?.[0]?.message?.content ?? '';
      return parseCanvasJson(content);
    } catch (error) {
      if (isAbortError(error)) {
        this.logger.debug('[openai] fallback aborted by client disconnect');
      } else {
        this.logger.error('Fallback non-streaming call failed', error);
      }
      return null;
    }
  }

  /**
   * Build the user message with context (mirrors ClaudeProvider logic)
   */
  private buildUserMessage(prompt: string, options: GenerateOptions): string {
    let message = `Create a ${options.diagramType} diagram: ${prompt}`;

    if (options.existingNodes?.length) {
      const existingIds = options.existingNodes.map(n => n.id).join(', ');
      message += `

## Extending existing canvas
The user wants to ADD new content to an existing canvas. Rules:
1. Do NOT duplicate any existing nodes or their content
2. New nodes should connect to existing nodes where logically appropriate
3. Use existing node IDs in edge references when connecting new → existing
4. Maintain consistent style (colors, sizing) with existing nodes
5. New node IDs must not conflict with existing IDs: ${existingIds}`;

      if (options.context) {
        message += `\n\nExisting canvas:\n${options.context}`;
      }
    } else if (options.context) {
      message += `\n\nContext: ${options.context}`;
    }

    message += '\n\nRespond with JSON only.';

    return message;
  }

  /**
   * Estimate credits for generation
   */
  estimateCredits(prompt: string, options: GenerateOptions): CreditEstimate {
    const systemPromptTokens = 300;
    const userMessageTokens = Math.ceil(prompt.length / 4) + 50;
    const estimatedInputTokens = systemPromptTokens + userMessageTokens;

    const maxNodes = options.maxNodes || 15;
    const tokensPerNode = 80;
    const tokensPerEdge = 40;
    const estimatedEdges = Math.ceil(maxNodes * 0.8);
    const estimatedOutputTokens = maxNodes * tokensPerNode + estimatedEdges * tokensPerEdge + 50;

    const inputCredits = Math.ceil(estimatedInputTokens / 1000);
    const outputCredits = Math.ceil(estimatedOutputTokens / 500);
    const baseCredits = inputCredits + outputCredits;

    const diagramTypeMultiplier = options.diagramType === DiagramType.ARCHITECTURE ? 1.5 : 1.0;
    const complexityMultiplier = maxNodes > 20 ? 1.3 : maxNodes > 10 ? 1.1 : 1.0;

    const totalCredits = Math.max(5, Math.ceil(baseCredits * diagramTypeMultiplier));

    return {
      credits: totalCredits,
      breakdown: {
        baseCredits,
        complexityMultiplier,
        diagramTypeMultiplier,
      },
      isApproximate: true,
    };
  }

  /**
   * Check provider health
   */
  async checkHealth(): Promise<ProviderHealth> {
    if (!this.client) {
      return {
        isHealthy: false,
        errorMessage: 'Provider not configured',
        lastChecked: new Date(),
      };
    }

    const startTime = Date.now();

    try {
      await this.client.chat.completions.create({
        model: this.resolveModel(),
        max_tokens: 5,
        messages: [{ role: 'user', content: 'ping' }],
      });

      return {
        isHealthy: true,
        latencyMs: Date.now() - startTime,
        lastChecked: new Date(),
      };
    } catch (error) {
      return {
        isHealthy: false,
        latencyMs: Date.now() - startTime,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
        lastChecked: new Date(),
      };
    }
  }
}
