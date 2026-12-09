import { operatorEndpoint, operatorFetch } from '../../../../common/config/operator-endpoint';
/**
 * OpenAIEmbeddingProvider (#1105)
 *
 * Embeds texts using OpenAI text-embedding-3-small (1536 dim).
 * Falls back to empty vectors when OPENAI_API_KEY is not configured
 * (graceful degradation — VectorRerankStage becomes a no-op).
 *
 * API key resolution order:
 *   1. Env var OPENAI_API_KEY
 *   2. Not found → isAvailable()=false, warn at startup
 *
 * Batching: OpenAI allows up to 2048 inputs per request;
 * we cap at BATCH_SIZE=100 to stay within rate limits.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider } from './embedding-provider.interface';
import { EmbeddingMetricsService } from './embedding-metrics.service';

const MODEL = 'text-embedding-3-small';
const DIMENSIONS = 1536;
const BATCH_SIZE = 100;
const TIMEOUT_MS = 30_000;

@Injectable()
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  private readonly logger = new Logger(OpenAIEmbeddingProvider.name);
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string | undefined;

  constructor(
    private readonly configService: ConfigService,
    private readonly metrics: EmbeddingMetricsService,
  ) {
    this.apiKey = this.configService.get<string>('OPENAI_EMBEDDING_API_KEY')?.trim();
    this.baseUrl = operatorEndpoint(this.configService.get<string>('OPENAI_EMBEDDING_BASE_URL'));

    if (!this.isAvailable()) {
      this.logger.warn('Embedding endpoint or API key not configured; vector reranking disabled');
    } else {
      this.logger.log(`OpenAIEmbeddingProvider initialised: model=${MODEL}`);
    }
  }

  isAvailable(): boolean {
    return !!this.apiKey && !!this.baseUrl;
  }

  getDimensions(): number {
    return DIMENSIONS;
  }

  getModelName(): string {
    return MODEL;
  }

  async embed(text: string): Promise<number[]> {
    const results = await this.embedBatch([text]);
    return results[0] ?? [];
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (!this.isAvailable() || !texts.length) {
      return texts.map(() => []);
    }

    const results: number[][] = [];

    // Split into batches
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const batchResults = await this.callApi(batch);
      results.push(...batchResults);
    }

    return results;
  }

  private async callApi(texts: string[]): Promise<number[][]> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await operatorFetch(`${this.baseUrl}/v1/embeddings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          input: texts,
          encoding_format: 'float',
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '(unreadable)');
        throw new Error(`OpenAI embedding API error ${response.status}: ${body}`);
      }

      const json = (await response.json()) as {
        data: Array<{ index: number; embedding: number[] }>;
        usage?: { prompt_tokens: number; total_tokens: number };
      };

      // Record API usage metrics (fire-and-forget, non-blocking)
      const totalTokens = json.usage?.total_tokens ?? 0;
      void this.metrics.recordApiCall(texts.length, totalTokens);

      // Sort by index to ensure correct order
      const sorted = json.data.sort((a, b) => a.index - b.index);
      return sorted.map(d => d.embedding);
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
