/**
 * Gemini Provider
 *
 * Implements the LLM Provider interface for Google's Gemini API.
 * Uses @ai-sdk/google's createGoogleGenerativeAI + streamText() for streaming.
 * JSON parsing and validation are delegated to shared canvas-json.utils.
 */

import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
import { streamText, generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { LanguageModel } from 'ai';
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
} from './llm-provider.interface';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { CanvasJsonResponse, buildCompactSystemPrompt } from '../prompts/templates';
import {
  parseCanvasJson,
  validateAndCleanCanvas,
  convertJsonNode,
  convertJsonEdge,
} from './canvas-json.utils';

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
 * Gemini Provider implementation
 *
 * Extends BaseLLMProvider directly. JSON parsing/validation logic is shared
 * via canvas-json.utils (same logic as ClaudeProvider).
 * Uses Vercel AI SDK (@ai-sdk/google) which is already a project dependency.
 */
@Injectable()
export class GeminiProvider extends BaseLLMProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private readonly apiKey: string | null = null;
  private readonly modelId: string;
  private readonly baseURL: string | undefined;

  readonly name = 'gemini';
  readonly displayName = 'Google Gemini';

  /**
   * @param configService - NestJS ConfigService (injected via DI for singleton instance)
   * @param dynamicApiKey - Optional BYOK API key. When provided, overrides GEMINI_API_KEY.
   * @param dynamicModel - Optional model ID override. When provided, overrides GEMINI_MODEL env var.
   *
   * BYOK usage: `new GeminiProvider(configService, byokKey, modelId)`
   * Singleton DI: injected by NestJS with only configService.
   */
  constructor(
    private readonly configService: ConfigService,
    @Optional() @Inject('DYNAMIC_API_KEY') dynamicApiKey?: string,
    @Optional() @Inject('DYNAMIC_MODEL') dynamicModel?: string,
  ) {
    super();

    const apiKey = dynamicApiKey ?? configService.get<string>('GEMINI_API_KEY');
    this.baseURL = operatorEndpoint(configService.get<string>(dynamicApiKey ? 'GEMINI_BYOK_BASE_URL' : 'GEMINI_BASE_URL'));
    this.modelId = dynamicModel ?? configService.get<string>('GEMINI_MODEL', 'gemini-1.5-pro');

    if (apiKey && this.baseURL) {
      this.apiKey = apiKey;
      if (dynamicApiKey) {
        this.logger.log(`Gemini provider initialized with BYOK key and model: ${this.modelId}`);
      } else {
        this.logger.log(`Gemini provider initialized with model: ${this.modelId}`);
      }
    } else {
      this.logger.debug('Gemini provider not configured: explicit endpoint or API key missing');
    }
  }

  get isAvailable(): boolean {
    return this.apiKey !== null;
  }

  /**
   * Get a Vercel AI SDK Gemini model instance.
   */
  private getModel(): LanguageModel {
    const google = createGoogleGenerativeAI({ apiKey: this.apiKey!, baseURL: this.baseURL!, fetch: operatorFetch });
    return google(this.modelId);
  }

  /**
   * Generate canvas elements using Gemini with streaming.
   *
   * Flow:
   *   1. Build system prompt and user message
   *   2. streamText() via @ai-sdk/google — accumulate text, emit PROGRESS chunks
   *   3. After stream ends, extract token usage
   *   4. Parse accumulated JSON → parseCanvasJson / validateAndCleanCanvas
   *   5. Yield NODE/EDGE/COMPLETE chunks
   */
  async *generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk> {
    if (!this.apiKey) {
      yield this.createErrorChunk(
        'PROVIDER_NOT_CONFIGURED',
        'Gemini provider is not configured. Please set GEMINI_API_KEY.',
        false,
      );
      return;
    }

    const systemPrompt = buildCompactSystemPrompt(
      options.diagramType,
      options.style as DiagramStyle | undefined,
      options.language as DiagramLanguage | undefined,
      options.maxNodes,
    );
    const userMessage = this.buildUserMessage(prompt, options);

    this.logger.debug(
      `Starting streaming canvas generation (Gemini): ${prompt.substring(0, 100)}...`,
    );

    if (options.signal?.aborted) {
      yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
      return;
    }

    const maxNodes = options.maxNodes ?? 15;
    const estimatedTotalLength = maxNodes * 80 * 4 + 200;

    try {
      const model = this.getModel();

      const { textStream, usage: usagePromise } = streamText({
        model,
        system: systemPrompt,
        prompt: userMessage,
        maxOutputTokens: 8192,
        ...(options.signal ? { abortSignal: options.signal } : {}),
      });

      let accumulatedText = '';
      let lastProgressLength = 0;
      let lastProgressTime = Date.now();

      for await (const textDelta of textStream) {
        if (options.signal?.aborted) {
          this.logger.log('Generation cancelled during streaming');
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }

        accumulatedText += textDelta;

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

      // Resolve usage after stream completes
      const usage = await usagePromise;
      const inputTokens = usage?.inputTokens ?? 0;
      const outputTokens = usage?.outputTokens ?? 0;

      this.logger.debug(
        `Stream complete. Input: ${inputTokens}, Output: ${outputTokens} tokens. Accumulated: ${accumulatedText.length} chars`,
      );

      let canvas: CanvasJsonResponse | null = parseCanvasJson(accumulatedText);

      if (!canvas) {
        this.logger.warn('First parse failed — retrying with non-streaming call');
        canvas = await this.fallbackNonStreamingParse(
          model,
          systemPrompt,
          userMessage,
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
        this.modelId,
        this.name,
      );

      this.logger.log(
        `Canvas generation complete: ${nodes.length} nodes, ${edges.length} edges, ${tokensUsed.totalTokens} tokens`,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' || error.name === 'APIUserAbortError')
      ) {
        this.logger.log('Canvas generation cancelled by user');
        yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
        return;
      }

      this.logger.error('Error during Gemini canvas generation', error);

      const message = error instanceof Error ? error.message : 'Unknown error occurred';
      const isRateLimited = message.includes('429') || message.toLowerCase().includes('quota');

      yield this.createErrorChunk(
        isRateLimited ? 'RATE_LIMITED' : 'GENERATION_ERROR',
        message,
        isRateLimited,
      );
    }
  }

  /**
   * Fallback: one non-streaming API call used when streaming yields unparseable JSON.
   */
  private async fallbackNonStreamingParse(
    model: LanguageModel,
    systemPrompt: string,
    userMessage: string,
    signal?: AbortSignal,
  ): Promise<CanvasJsonResponse | null> {
    try {
      const { text } = await generateText({
        model,
        system: systemPrompt,
        prompt: userMessage,
        maxOutputTokens: 8192,
        ...(signal ? { abortSignal: signal } : {}),
      });
      return parseCanvasJson(text);
    } catch (error) {
      this.logger.error('Fallback non-streaming call failed', error);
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
    if (!this.apiKey) {
      return {
        isHealthy: false,
        errorMessage: 'Provider not configured',
        lastChecked: new Date(),
      };
    }

    const startTime = Date.now();

    try {
      const model = this.getModel();

      await generateText({
        model,
        prompt: 'ping',
        maxOutputTokens: 5,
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
