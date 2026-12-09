import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
/**
 * Report Generation Service
 *
 * Calls Claude API (or BYOK provider) to generate structured reports from
 * serialized canvas text.
 *
 * Implements AI-001 report generation spec (v2):
 *  - outputType별 프롬프트 분기 (summary / action_items / minutes / full_report)
 *  - 크레딧 정책: 기본 + 노드 수 가산
 *  - Phase 1: 단일 API 호출 (스트리밍 Phase 2)
 *
 * BYOK (AI-BYOK-001):
 *  - userId가 있으면 UserAiKeyService를 통해 BYOK 키 조회
 *  - BYOK 키 있으면 직접 SDK generateText() 패턴 사용 (멀티 프로바이더)
 *  - BYOK 키 없으면 기존 Anthropic SDK 경로 유지
 *
 * P1-A 변경사항:
 *  - @ai-sdk/anthropic 제거 → @anthropic-ai/sdk 직접 사용
 *  - @ai-sdk/openai 제거 → openai 직접 사용
 *  - @ai-sdk/google + ai 는 Gemini 전용으로 유지
 */

import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../../common/errors';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { ReportOutputType, ReportLanguage } from '../dto/generate-report.dto';
import { UserAiKeyService } from './user-ai-key.service';
import { AiProvider } from '../../../entities/user-ai-key.entity';

export interface GenerateReportOptions {
  serializedCanvas: string;
  outputType: ReportOutputType;
  language: ReportLanguage;
  context?: string | undefined;
  nodeCount: number;
  /** Optional: userId to enable BYOK key lookup */
  userId?: string | undefined;
  /** Optional: preferred BYOK provider (defaults to 'anthropic') */
  byokProvider?: AiProvider | undefined;
}

export interface ReportResult {
  content: string;
  creditsUsed: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  provider?: string;
}

@Injectable()
export class ReportGenerationService {
  private readonly logger = new Logger(ReportGenerationService.name);
  private readonly client: Anthropic | null = null;
  private readonly modelId: string;

  /** Credit table per outputType */
  private readonly BASE_CREDITS: Record<ReportOutputType, number> = {
    [ReportOutputType.SUMMARY]: 3,
    [ReportOutputType.ACTION_ITEMS]: 3,
    [ReportOutputType.MINUTES]: 5,
    [ReportOutputType.FULL_REPORT]: 8,
  };

  constructor(
    private readonly configService: ConfigService,
    private readonly userAiKeyService: UserAiKeyService,
  ) {
    const apiKey = this.configService.get<string>('ANTHROPIC_API_KEY');
    const baseURL = operatorEndpoint(this.configService.get<string>('ANTHROPIC_BASE_URL'));
    this.modelId = this.configService.get<string>('ANTHROPIC_MODEL', 'claude-sonnet-4-20250514');

    if (apiKey && baseURL) {
      this.client = new Anthropic({ apiKey, baseURL, fetch: operatorFetch });
      this.logger.log(`ReportGenerationService initialized with model: ${this.modelId}`);
    } else {
      this.logger.warn('ReportGenerationService: ANTHROPIC_API_KEY not configured');
    }
  }

  private requireByokEndpoint(key: string): string {
    const endpoint = operatorEndpoint(this.configService.get<string>(key));
    if (!endpoint) throw new InternalServerErrorException('The selected AI provider endpoint is not configured');
    return endpoint;
  }

  get isAvailable(): boolean {
    return this.client !== null;
  }

  /**
   * Estimate credit cost for a report generation request.
   * Base credits + node-count surcharge (spec v2: +1 for 21-50, +2 for 51+)
   */
  estimateCredits(outputType: ReportOutputType, nodeCount: number): number {
    const base = this.BASE_CREDITS[outputType];
    const surcharge = nodeCount >= 51 ? 2 : nodeCount >= 21 ? 1 : 0;
    return base + surcharge;
  }

  /**
   * Generate a report from serialized canvas text.
   *
   * BYOK path: if userId is provided and a BYOK key exists, uses direct SDK.
   * Fallback path: uses the system Anthropic key.
   */
  async generateReport(options: GenerateReportOptions): Promise<ReportResult> {
    if (!options.serializedCanvas || options.serializedCanvas.trim().length === 0) {
      throw new BadRequestException('캔버스가 비어있어 보고서를 생성할 수 없습니다.');
    }

    const startTime = Date.now();
    const creditsUsed = this.estimateCredits(options.outputType, options.nodeCount);
    const systemPrompt = this.buildSystemPrompt(options.language);
    const userMessage = this.buildUserMessage(options);

    this.logger.debug(
      `Generating ${options.outputType} report: nodes=${options.nodeCount} lang=${options.language} userId=${options.userId ?? 'anonymous'}`,
    );

    // -----------------------------------------------------------------------
    // BYOK path: try user's own key first
    // -----------------------------------------------------------------------
    if (options.userId) {
      const provider: AiProvider = options.byokProvider ?? 'anthropic';
      const byokKey = await this.userAiKeyService.getDecryptedKey(options.userId, provider);

      if (byokKey) {
        this.logger.debug(`BYOK path: userId=${options.userId} provider=${provider}`);
        return this.generateWithByok(
          byokKey,
          provider,
          systemPrompt,
          userMessage,
          creditsUsed,
          startTime,
        );
      }
    }

    // -----------------------------------------------------------------------
    // System key (Anthropic SDK) fallback
    // -----------------------------------------------------------------------
    if (!this.client) {
      throw new InternalServerErrorException(
        'AI provider is not configured. Please set ANTHROPIC_API_KEY.',
      );
    }

    return this.generateWithSystemKey(systemPrompt, userMessage, creditsUsed, startTime);
  }

  // ============================================================================
  // Private: BYOK generation via direct SDKs
  // ============================================================================

  private async generateWithByok(
    apiKey: string,
    provider: AiProvider,
    systemPrompt: string,
    userPrompt: string,
    creditsUsed: number,
    startTime: number,
  ): Promise<ReportResult> {
    try {
      switch (provider) {
        case 'anthropic':
          return await this.generateWithByokAnthropic(apiKey, systemPrompt, userPrompt, creditsUsed, startTime);
        case 'openai':
          return await this.generateWithByokOpenAI(apiKey, systemPrompt, userPrompt, creditsUsed, startTime);
        case 'gemini':
          return await this.generateWithByokGemini(apiKey, systemPrompt, userPrompt, creditsUsed, startTime);
        default: {
          const _exhaustive: never = provider;
          throw new InternalServerErrorException(`Unknown BYOK provider: ${_exhaustive}`);
        }
      }
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof InternalServerErrorException) {
        throw error;
      }
      this.logger.error(`BYOK report generation error (provider=${provider})`, error);
      throw new InternalServerErrorException(
        `BYOK 보고서 생성 중 오류가 발생했습니다: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /** BYOK: Anthropic direct SDK */
  private async generateWithByokAnthropic(
    apiKey: string,
    systemPrompt: string,
    userPrompt: string,
    creditsUsed: number,
    startTime: number,
  ): Promise<ReportResult> {
    const baseURL = this.requireByokEndpoint('ANTHROPIC_BYOK_BASE_URL');
    const anthropic = new Anthropic({ apiKey, baseURL, fetch: operatorFetch });
    const response = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const inputTokens = response.usage?.input_tokens ?? 0;
    const outputTokens = response.usage?.output_tokens ?? 0;
    const durationMs = Date.now() - startTime;

    let text = '';
    for (const block of response.content) {
      if (block.type === 'text') text += block.text;
    }

    if (!text.trim()) {
      throw new BusinessException(
        ErrorCode.AI_GENERATION_FAILED,
        'AI response was empty. Please try again.',
        500,
      );
    }

    this.logger.log(
      `BYOK(anthropic) report generated: credits=${creditsUsed} tokens=${inputTokens}+${outputTokens} ${durationMs}ms`,
    );

    return { content: text.trim(), creditsUsed, inputTokens, outputTokens, durationMs, provider: 'anthropic' };
  }

  /** BYOK: OpenAI direct SDK */
  private async generateWithByokOpenAI(
    apiKey: string,
    systemPrompt: string,
    userPrompt: string,
    creditsUsed: number,
    startTime: number,
  ): Promise<ReportResult> {
    const baseURL = this.requireByokEndpoint('OPENAI_BYOK_BASE_URL');
    const openai = new OpenAI({ apiKey, baseURL, fetch: operatorFetch });
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 4096,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const text = completion.choices[0]?.message?.content ?? '';
    const inputTokens = completion.usage?.prompt_tokens ?? 0;
    const outputTokens = completion.usage?.completion_tokens ?? 0;
    const durationMs = Date.now() - startTime;

    if (!text.trim()) {
      throw new BusinessException(
        ErrorCode.AI_GENERATION_FAILED,
        'AI response was empty. Please try again.',
        500,
      );
    }

    this.logger.log(
      `BYOK(openai) report generated: credits=${creditsUsed} tokens=${inputTokens}+${outputTokens} ${durationMs}ms`,
    );

    return { content: text.trim(), creditsUsed, inputTokens, outputTokens, durationMs, provider: 'openai' };
  }

  /** BYOK: Gemini via @ai-sdk/google + ai (Vercel AI SDK — kept for Gemini only) */
  private async generateWithByokGemini(
    apiKey: string,
    systemPrompt: string,
    userPrompt: string,
    creditsUsed: number,
    startTime: number,
  ): Promise<ReportResult> {
    const baseURL = this.requireByokEndpoint('GEMINI_BYOK_BASE_URL');
    const model = createGoogleGenerativeAI({ apiKey, baseURL, fetch: operatorFetch })('gemini-1.5-pro');
    const { text, usage } = await generateText({
      model,
      system: systemPrompt,
      prompt: userPrompt,
      maxOutputTokens: 4096,
    });

    if (!text.trim()) {
      throw new BusinessException(
        ErrorCode.AI_GENERATION_FAILED,
        'AI response was empty. Please try again.',
        500,
      );
    }

    const durationMs = Date.now() - startTime;
    this.logger.log(
      `BYOK(gemini) report generated: credits=${creditsUsed} tokens=${usage?.inputTokens ?? 0}+${usage?.outputTokens ?? 0} ${durationMs}ms`,
    );

    return {
      content: text.trim(),
      creditsUsed,
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
      durationMs,
      provider: 'gemini',
    };
  }

  // ============================================================================
  // Private: system key generation via Anthropic SDK
  // ============================================================================

  private async generateWithSystemKey(
    systemPrompt: string,
    userMessage: string,
    creditsUsed: number,
    startTime: number,
  ): Promise<ReportResult> {
    try {
      const response = await this.client!.messages.create({
        model: this.modelId,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
      });

      const inputTokens = response.usage?.input_tokens ?? 0;
      const outputTokens = response.usage?.output_tokens ?? 0;
      const durationMs = Date.now() - startTime;

      let content = '';
      for (const block of response.content) {
        if (block.type === 'text') {
          content += block.text;
        }
      }

      if (!content.trim()) {
        throw new BusinessException(
          ErrorCode.AI_GENERATION_FAILED,
          'AI response was empty. Please try again.',
          500,
        );
      }

      this.logger.log(
        `System-key report generated: ${creditsUsed} credits, ${inputTokens}+${outputTokens} tokens, ${durationMs}ms`,
      );

      return {
        content: content.trim(),
        creditsUsed,
        inputTokens,
        outputTokens,
        durationMs,
        provider: 'anthropic',
      };
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof InternalServerErrorException) {
        throw error;
      }

      this.logger.error('Error generating report (system key)', error);

      if (error instanceof Anthropic.APIError) {
        if (error.status === 429) {
          throw new InternalServerErrorException(
            'AI API rate limit exceeded. 잠시 후 다시 시도해주세요.',
          );
        }
        if (error.status === 529) {
          throw new InternalServerErrorException('AI API overloaded. 잠시 후 다시 시도해주세요.');
        }
      }

      throw new InternalServerErrorException(
        `보고서 생성 중 오류가 발생했습니다: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  // ============================================================================
  // Prompt Builders
  // ============================================================================

  private buildSystemPrompt(language: ReportLanguage): string {
    const langInstruction =
      language === ReportLanguage.KO
        ? '반드시 한국어로 작성하세요.'
        : language === ReportLanguage.EN
          ? 'Write in English.'
          : '日本語で書いてください。';

    return (
      `당신은 시각적 캔버스 다이어그램을 분석하는 전문 AI입니다.\n` +
      `사용자의 캔버스에서 중요한 정보를 추출하고 지정된 형식으로 출력하세요.\n` +
      `캔버스의 노드(카드)와 연결선(엣지)을 분석하여 핵심 내용과 흐름을 파악하세요.\n` +
      `${langInstruction}\n` +
      `출력은 Markdown 형식으로 작성하세요.`
    );
  }

  private buildUserMessage(options: GenerateReportOptions): string {
    const contextSection = options.context ? `\n\n## 추가 컨텍스트\n${options.context}` : '';

    const canvasSection = `\n\n## 캔버스 내용\n\`\`\`\n${options.serializedCanvas}\n\`\`\``;

    const taskSection = `\n\n## 요청\n${this.buildTaskInstruction(options.outputType, options.language)}`;

    return `캔버스 분석 요청입니다.${contextSection}${canvasSection}${taskSection}`;
  }

  private buildTaskInstruction(outputType: ReportOutputType, language: ReportLanguage): string {
    switch (outputType) {
      case ReportOutputType.SUMMARY:
        return language === ReportLanguage.EN
          ? 'Generate a concise summary (3-5 sentences) covering: main topics, key flows, and conclusions.'
          : '위 캔버스를 3~5문장으로 간결하게 요약해주세요. 핵심 주제, 주요 흐름, 결론을 포함하세요.';

      case ReportOutputType.ACTION_ITEMS:
        return language === ReportLanguage.EN
          ? 'Extract all action items in the format: `- [ ] Assignee: Task (Deadline)`. If unclear, use "TBD" for assignee/deadline.'
          : '캔버스에서 액션 아이템을 모두 추출해주세요.\n형식: `- [ ] 담당자: 할 일 (기한)`\n담당자나 기한이 불명확한 경우 "미정"으로 표기하세요.';

      case ReportOutputType.MINUTES:
        return language === ReportLanguage.EN
          ? `Generate meeting minutes in this format:\n## Meeting Minutes\n### Participants\n### Agenda\n### Discussion\n### Decisions\n### Next Steps`
          : `회의록 형식으로 작성해주세요:\n## 회의록\n### 참석자\n### 안건\n### 논의 내용\n### 결정사항\n### 다음 단계`;

      case ReportOutputType.FULL_REPORT:
        return language === ReportLanguage.EN
          ? `Generate a comprehensive report with these sections:\n## Overview\n## Key Contents\n## Flow Analysis\n## Conclusions & Recommendations\n## Action Items`
          : `다음 섹션을 포함한 종합 보고서를 작성해주세요:\n## 개요\n## 주요 내용\n## 흐름 분석\n## 결론 및 제안\n## 액션 아이템`;

      default:
        return '캔버스 내용을 분석하여 요약해주세요.';
    }
  }
}
