/**
 * Claude Provider
 *
 * Implements the LLM Provider interface for Anthropic's Claude API.
 * Uses Structured Output (JSON) for efficient canvas generation with minimal token usage.
 */

import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
import Anthropic from '@anthropic-ai/sdk';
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
import {
  CanvasJsonResponse,
  CanvasJsonNode,
  CanvasJsonEdge,
  buildCompactSystemPrompt,
} from '../prompts/templates';
import {
  parseCanvasJson as sharedParseCanvasJson,
  validateAndCleanCanvas as sharedValidateAndCleanCanvas,
  type ValidationResult,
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
 * Claude Provider implementation
 * Uses Structured Output (single API call with JSON response) to minimize token usage
 */
@Injectable()
export class ClaudeProvider extends BaseLLMProvider {
  private readonly logger = new Logger(ClaudeProvider.name);
  private readonly client: Anthropic | null = null;
  private readonly modelId: string;

  readonly name = 'claude';
  readonly displayName = 'Claude (Anthropic)';

  /**
   * @param configService - NestJS ConfigService (injected via DI for singleton instance)
   * @param dynamicApiKey - Optional BYOK API key. When provided, overrides ANTHROPIC_API_KEY.
   * @param dynamicModel - Optional model ID override. When provided, overrides ANTHROPIC_MODEL env var.
   *
   * BYOK usage: `new ClaudeProvider(configService, byokKey, modelId)`
   * Singleton DI: injected by NestJS with only configService (no overrides).
   */
  constructor(
    private readonly configService: ConfigService,
    @Optional() @Inject('DYNAMIC_API_KEY') dynamicApiKey?: string,
    @Optional() @Inject('DYNAMIC_MODEL') dynamicModel?: string,
  ) {
    super();

    const apiKey = dynamicApiKey ?? this.configService.get<string>('ANTHROPIC_API_KEY');
    this.modelId =
      dynamicModel ?? this.configService.get<string>('ANTHROPIC_MODEL', 'claude-sonnet-4-20250514');

    const baseURL = operatorEndpoint(this.configService.get<string>(dynamicApiKey ? 'ANTHROPIC_BYOK_BASE_URL' : 'ANTHROPIC_BASE_URL'));
    if (apiKey && baseURL) {
      this.client = new Anthropic({ apiKey, baseURL, timeout: 30_000, fetch: operatorFetch });
    } else {
      this.logger.debug('Anthropic provider needs its configured endpoint and API key');
    }
  }

  get isAvailable(): boolean {
    return this.client !== null;
  }

  /**
   * Generate canvas elements using Claude with real streaming.
   *
   * Flow:
   *   1. Start stream with retry on 429/529 (startStreamWithRetry)
   *   2. Consume stream events — accumulate text, emit PROGRESS chunks periodically
   *   3. After stream ends, call stream.finalMessage() to get usage
   *   4. Parse accumulated JSON → validate → yield NODE/EDGE/COMPLETE chunks
   *
   * If JSON parsing fails after streaming, falls back to one non-streaming call.
   */
  async *generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk> {
    if (!this.client) {
      yield this.createErrorChunk(
        'PROVIDER_NOT_CONFIGURED',
        'Claude provider is not configured. Please set ANTHROPIC_API_KEY.',
        false,
      );
      return;
    }

    // Build prompts
    const systemPrompt = buildCompactSystemPrompt(
      options.diagramType,
      options.style as DiagramStyle | undefined,
      options.language as DiagramLanguage | undefined,
      options.maxNodes,
    );
    const userMessage = this.buildUserMessage(prompt, options);
    const maxTokens = 8192;

    this.logger.debug(`Starting streaming canvas generation: ${prompt.substring(0, 100)}...`);
    this.logger.debug(`System prompt length: ${systemPrompt.length} chars`);

    if (options.signal?.aborted) {
      yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
      return;
    }

    // Estimated total output length for progress calculation (~4 chars/token, 80 tokens/node)
    const maxNodes = options.maxNodes ?? 15;
    const estimatedTotalLength = maxNodes * 80 * 4 + 200;

    const requestBody = {
      model: this.modelId,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user' as const, content: userMessage }],
    };

    try {
      // --- Phase 1: start stream (with 429/529 retry) ---
      const stream = await this.startStreamWithRetry(requestBody, options.signal);

      // --- Phase 2: consume stream, accumulate text, emit PROGRESS ---
      let accumulatedText = '';
      let lastProgressLength = 0;
      let lastProgressTime = Date.now();

      for await (const event of stream) {
        if (options.signal?.aborted) {
          this.logger.log('Generation cancelled during streaming');
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }

        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          accumulatedText += event.delta.text;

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

      // --- Phase 3: get usage from final message ---
      const finalMsg = await stream.finalMessage();
      const inputTokens = finalMsg.usage?.input_tokens ?? 0;
      const outputTokens = finalMsg.usage?.output_tokens ?? 0;

      this.logger.debug(
        `Stream complete. Input: ${inputTokens}, Output: ${outputTokens} tokens. Accumulated: ${accumulatedText.length} chars`,
      );

      // --- Phase 4: parse JSON ---
      let canvas = this.parseCanvasJson(accumulatedText);

      if (!canvas) {
        this.logger.warn('First parse failed — retrying with non-streaming call');
        canvas = await this.fallbackNonStreamingParse(requestBody, options.signal);
      }

      if (!canvas) {
        yield this.createErrorChunk(
          'PARSE_ERROR',
          'Failed to parse canvas JSON from AI response',
          true,
        );
        return;
      }

      // --- Phase 5: validate & yield nodes/edges ---
      const validationResult = this.validateAndCleanCanvas(canvas, options.diagramType);
      canvas = validationResult.canvas;

      if (validationResult.warnings.length > 0) {
        this.logger.warn(`Canvas validation warnings: ${validationResult.warnings.join(' | ')}`);
      }

      // #1183: Sequence semantic auto-retry — 1 LLM re-call if too many issues
      if (
        validationResult.sequenceIssueCount &&
        validationResult.sequenceIssueCount >= 2 &&
        options.diagramType === DiagramType.SEQUENCE &&
        !options._isRetry // prevent infinite loop
      ) {
        this.logger.warn(
          `[#1183] Sequence has ${validationResult.sequenceIssueCount} semantic issues — attempting auto-fix retry`,
        );
        yield this.createProgressChunk(90, 100, 'Improving sequence diagram quality...');

        try {
          const fixPrompt = [
            'The previous sequence diagram had these issues:',
            ...validationResult.warnings
              .filter((w: string) => w.startsWith('[sequence]'))
              .slice(0, 5),
            '',
            'Fix these issues:',
            '1. Every participant (y=0) MUST have a clear actor/system name (nouns like "User", "Auth Service")',
            '2. Messages should flow between DIFFERENT participants (cross-column edges)',
            '3. Do NOT chain messages in the same column',
            '',
            'Regenerate the COMPLETE corrected JSON.',
          ].join('\n');

          const _retryOptions = { ...options, _isRetry: true };
          // Re-use fallback non-streaming for the fix call
          const fixMessages = [
            ...requestBody.messages,
            {
              role: 'user' as const,
              content: `Previous output:\n${accumulatedText.substring(0, 2000)}\n\n${fixPrompt}`,
            },
          ];
          const fixedCanvas = await this.fallbackNonStreamingParse(
            { ...requestBody, messages: fixMessages },
            options.signal,
          );

          if (fixedCanvas && fixedCanvas.nodes.length > 0) {
            const fixValidation = this.validateAndCleanCanvas(fixedCanvas, options.diagramType);
            const fixIssues = fixValidation.sequenceIssueCount ?? 0;
            if (fixIssues < (validationResult.sequenceIssueCount ?? 0)) {
              this.logger.log(
                `[#1183] Retry improved: ${validationResult.sequenceIssueCount} → ${fixIssues} issues`,
              );
              canvas = fixValidation.canvas;
              // Update validation result for downstream
            } else {
              this.logger.warn(
                `[#1183] Retry did not improve (${fixIssues} issues) — keeping original`,
              );
            }
          }
        } catch (retryErr) {
          this.logger.warn(`[#1183] Retry failed — keeping original: ${retryErr}`);
        }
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
          this.logger.log('Generation cancelled during node streaming');
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }
        const node = this.convertJsonNode(jsonNode);
        nodes.push(node);
        yield this.createNodeChunk(node);
        await delay(10);
      }

      for (const jsonEdge of canvas.edges) {
        if (options.signal?.aborted) {
          this.logger.log('Generation cancelled during edge streaming');
          yield this.createErrorChunk('CANCELLED', 'Generation was cancelled', false);
          return;
        }
        const edge = this.convertJsonEdge(jsonEdge, options.diagramType);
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

      this.logger.error('Error during canvas generation', error);

      if (error instanceof Anthropic.APIError) {
        const isRateLimited = error.status === 429;
        const isOverloaded = error.status === 529;
        yield this.createErrorChunk(
          isRateLimited ? 'RATE_LIMITED' : isOverloaded ? 'OVERLOADED' : 'API_ERROR',
          error.message,
          isRateLimited || isOverloaded,
        );
      } else {
        yield this.createErrorChunk(
          'GENERATION_ERROR',
          error instanceof Error ? error.message : 'Unknown error occurred',
          false,
        );
      }
    }
  }

  /**
   * Start a streaming request with retry on 429/529.
   *
   * Only the initial connection attempt is retried. Once streaming has begun,
   * mid-stream errors propagate directly to the caller.
   */
  private async startStreamWithRetry(
    body: Parameters<Anthropic['messages']['stream']>[0],
    signal?: AbortSignal,
    maxRetries = 3,
  ): Promise<ReturnType<Anthropic['messages']['stream']>> {
    const RETRY_DELAYS_MS = [1000, 3000, 5000];

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const stream = this.client!.messages.stream(body, { signal });

        // Wait until the HTTP connection is established (or fail fast on error).
        await new Promise<void>((resolve, reject) => {
          stream.on('connect', () => resolve());
          stream.on('error', err => reject(err));
          // Resolve on end in case the stream completes before 'connect' fires
          // (e.g., very short responses).
          stream.on('end', () => resolve());
        });

        return stream;
      } catch (error) {
        const isRetryable =
          error instanceof Anthropic.APIError && (error.status === 429 || error.status === 529);

        if (isRetryable && attempt < maxRetries) {
          const waitMs = RETRY_DELAYS_MS[attempt] ?? 5000;
          const statusCode = (error as { status?: number }).status;
          this.logger.warn(
            `Stream start failed (${statusCode}), retrying in ${waitMs}ms (attempt ${attempt + 1}/${maxRetries})`,
          );
          await delay(waitMs);
          continue;
        }

        throw error;
      }
    }

    // Unreachable — loop always returns or throws before this point.
    throw new Error('startStreamWithRetry: exhausted retries');
  }

  /**
   * #1184: Lightweight structured LLM call for pre-analysis.
   * Returns raw JSON string. max_tokens capped, temperature 0.
   */
  async callStructured(
    prompt: string,
    maxTokens = 512,
    signal?: AbortSignal,
  ): Promise<string | null> {
    if (!this.client) return null;
    try {
      const response = await this.client.messages.create(
        {
          model: this.modelId,
          max_tokens: maxTokens,
          system: 'You are a JSON-only assistant. Output valid JSON with no commentary.',
          messages: [{ role: 'user', content: prompt }],
          stream: false,
          temperature: 0,
        },
        { signal },
      );
      let text = '';
      for (const block of response.content) {
        if (block.type === 'text') text += block.text;
      }
      return text.trim() || null;
    } catch (err) {
      this.logger.warn(
        `[#1184] callStructured failed: ${err instanceof Error ? err.message : err}`,
      );
      return null;
    }
  }

  /**
   * Fallback: one non-streaming API call used when streaming yields unparseable JSON.
   */
  private async fallbackNonStreamingParse(
    body: {
      model: string;
      max_tokens: number;
      system: string;
      messages: Array<{ role: 'user'; content: string }>;
    },
    signal?: AbortSignal,
  ): Promise<CanvasJsonResponse | null> {
    try {
      const response = await this.client!.messages.create({ ...body, stream: false }, { signal });
      let jsonContent = '';
      for (const block of response.content) {
        if (block.type === 'text') {
          jsonContent += block.text;
        }
      }
      return this.parseCanvasJson(jsonContent);
    } catch (error) {
      this.logger.error('Fallback non-streaming call failed', error);
      return null;
    }
  }

  /**
   * Parse JSON response from the LLM.
   * Handles both raw JSON and markdown-wrapped JSON.
   * Marked protected so subclasses and sibling providers can reuse it.
   */
  // #1142: Delegate to shared canvas-json.utils (eliminates ~30 lines duplication)
  protected parseCanvasJson(content: string): CanvasJsonResponse | null {
    return sharedParseCanvasJson(content);
  }

  // #1142: Delegate to shared canvas-json.utils (eliminates ~200 lines duplication)
  protected validateAndCleanCanvas(
    canvas: CanvasJsonResponse,
    diagramType?: DiagramType,
  ): ValidationResult {
    return sharedValidateAndCleanCanvas(canvas, diagramType);
  }

  // #1142: ~280 lines of duplicated parseCanvasJson + validateAndCleanCanvas +
  // validateDiagramStructure removed — now delegated to canvas-json.utils.ts
  // See git history for the original implementation.

  /**
   * #63: Analyze an image using Claude Vision API
   */
  async analyzeImage(
    imageBase64: string,
    prompt: string,
    language = 'ko',
  ): Promise<import('./llm-provider.interface').VisionAnalysisResult> {
    if (!this.client) {
      throw new Error('Claude client not configured');
    }

    const langInstruction = language === 'ko' ? '한국어로 응답하세요.' : `Respond in ${language}.`;
    const systemPrompt = `You are a diagram analysis expert. Analyze the provided canvas screenshot and respond ONLY with valid JSON:
{
  "description": "<overall description of the diagram>",
  "suggestions": ["<improvement suggestion 1>", "<suggestion 2>", ...],
  "detectedElements": ["<element type 1>", "<element type 2>", ...]
}
${langInstruction} Keep suggestions actionable and concise.`;

    const userPrompt = prompt || '이 다이어그램을 분석하고 개선 제안을 해주세요.';

    const message = await this.client.messages.create({
      model: this.modelId,
      max_tokens: 1024,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/png', data: imageBase64 },
            },
            { type: 'text', text: userPrompt },
          ],
        },
      ],
    });

    const raw = message.content.find(b => b.type === 'text')?.text ?? '';
    const inputTokens = message.usage?.input_tokens ?? 0;
    const outputTokens = message.usage?.output_tokens ?? 0;

    try {
      const cleaned = raw
        .replace(/```(?:json)?\s*/g, '')
        .replace(/```\s*$/g, '')
        .trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {};

      return {
        description: parsed.description ?? raw,
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
        detectedElements: Array.isArray(parsed.detectedElements) ? parsed.detectedElements : [],
        tokensUsed: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
      };
    } catch {
      return {
        description: raw,
        suggestions: [],
        detectedElements: [],
        tokensUsed: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
      };
    }
  }

  /**
   * Convert JSON node to CanvasNode.
   *
   * NOTE: By the time this is called, validateAndCleanCanvas has already promoted
   * generic "text" nodes to specialised types via ROLE_TO_TYPE.  This method just
   * passes the (already-correct) type through, but also stores diagramRole so the
   * FE can apply additional CSS/UX hints (e.g. TextNode roleClasses fallback).
   */
  protected convertJsonNode(jsonNode: CanvasJsonNode): CanvasNode {
    return {
      id: jsonNode.id,
      type: jsonNode.type,
      x: jsonNode.x,
      y: jsonNode.y,
      width: jsonNode.width,
      height: jsonNode.height,
      ...(jsonNode.text && { text: jsonNode.text }),
      ...(jsonNode.color && { color: jsonNode.color }),
      ...(jsonNode.label && { label: jsonNode.label }),
      ...(jsonNode.diagramRole && { diagramRole: jsonNode.diagramRole }),
    };
  }

  /**
   * Convert JSON edge to CanvasEdge
   */
  protected convertJsonEdge(jsonEdge: CanvasJsonEdge, diagramType?: string): CanvasEdge {
    // #32: Diagram-type-specific default edge styles
    const defaultEdgeTypes = {
      flowchart: 'smoothstep',
      erd: 'straight',
      sequence: 'step',
      mindmap: 'smoothstep',
    } as const;
    const edgeType =
      jsonEdge.edgeType ||
      (diagramType && diagramType in defaultEdgeTypes
        ? defaultEdgeTypes[diagramType as keyof typeof defaultEdgeTypes]
        : undefined);

    return {
      id: jsonEdge.id,
      fromNode: jsonEdge.fromNode,
      toNode: jsonEdge.toNode,
      ...(jsonEdge.fromSide && { fromSide: jsonEdge.fromSide }),
      ...(jsonEdge.toSide && { toSide: jsonEdge.toSide }),
      ...(jsonEdge.label && { label: jsonEdge.label }),
      ...(jsonEdge.color && { color: jsonEdge.color }),
      ...(edgeType && { edgeType }),
    };
  }

  /**
   * Build the user message with context
   */
  protected buildUserMessage(prompt: string, options: GenerateOptions): string {
    let message = `Create a ${options.diagramType} diagram: ${prompt}`;

    if (options.existingNodes?.length) {
      // Rich extension instructions: the serialized canvas structure is already
      // embedded in options.context by ai.service.ts. Here we add explicit
      // behavioural rules so the model knows how to extend the canvas correctly.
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
   * Updated for Structured Output approach (single API call, ~80% less tokens)
   */
  estimateCredits(prompt: string, options: GenerateOptions): CreditEstimate {
    // Compact system prompt: ~300 tokens (vs ~600 with Tool Use)
    const systemPromptTokens = 300;

    // User message: ~4 chars per token
    const userMessageTokens = Math.ceil(prompt.length / 4) + 50; // +50 for wrapper text

    // Total input: system + user (single API call)
    const estimatedInputTokens = systemPromptTokens + userMessageTokens;

    // Output estimation: ~80 tokens per node (JSON is compact)
    const maxNodes = options.maxNodes || 15;
    const tokensPerNode = 80;
    const tokensPerEdge = 40;
    const estimatedEdges = Math.ceil(maxNodes * 0.8); // ~0.8 edges per node on average

    const estimatedOutputTokens = maxNodes * tokensPerNode + estimatedEdges * tokensPerEdge + 50; // +50 for summary

    // Credit calculation (unchanged formula, but much lower token counts)
    // - 1 credit per 1000 input tokens
    // - 1 credit per 500 output tokens
    // - Minimum 3 credits (reduced from 5 due to efficiency gains)
    const inputCredits = Math.ceil(estimatedInputTokens / 1000);
    const outputCredits = Math.ceil(estimatedOutputTokens / 500);
    const baseCredits = inputCredits + outputCredits;

    // Diagram type multiplier
    const diagramTypeMultiplier = options.diagramType === DiagramType.ARCHITECTURE ? 1.5 : 1.0;

    const totalCredits = Math.max(5, Math.ceil(baseCredits * diagramTypeMultiplier));

    return {
      credits: totalCredits,
      breakdown: {
        baseCredits,
        complexityMultiplier: maxNodes > 20 ? 1.3 : maxNodes > 10 ? 1.1 : 1.0,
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
      // Simple API call to verify connectivity
      await this.client.messages.create({
        model: this.modelId,
        max_tokens: 10,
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
