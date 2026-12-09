/**
 * SelfHostedEmbeddingProvider (#1105)
 *
 * HTTP client for a self-hosted multilingual-e5-large embedding server
 * (planned for sb-desktop). 1024-dimensional output.
 *
 * Configuration:
 *   SELF_HOSTED_EMBEDDING_URL  — base URL of the embedding server
 *                                (e.g. http://localhost:8080)
 *
 * Disabled (isAvailable=false) when SELF_HOSTED_EMBEDDING_URL is not set.
 * Expected server API:
 *   POST /embeddings
 *   Body: { texts: string[] }
 *   Response: { embeddings: number[][] }
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider } from './embedding-provider.interface';

const DIMENSIONS = 1024;
const TIMEOUT_MS = 30_000;

@Injectable()
export class SelfHostedEmbeddingProvider implements EmbeddingProvider {
  private readonly logger = new Logger(SelfHostedEmbeddingProvider.name);
  private readonly baseUrl: string | undefined;

  constructor(private readonly configService: ConfigService) {
    this.baseUrl = this.configService.get<string>('SELF_HOSTED_EMBEDDING_URL');

    if (this.baseUrl) {
      this.logger.log(`SelfHostedEmbeddingProvider initialised: url=${this.baseUrl}`);
    }
  }

  isAvailable(): boolean {
    return !!this.baseUrl;
  }

  getDimensions(): number {
    return DIMENSIONS;
  }

  getModelName(): string {
    return 'multilingual-e5-large';
  }

  async embed(text: string): Promise<number[]> {
    const results = await this.embedBatch([text]);
    return results[0] ?? [];
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (!this.baseUrl || !texts.length) {
      return texts.map(() => []);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(`${this.baseUrl}/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '(unreadable)');
        throw new Error(`Self-hosted embedding server error ${response.status}: ${body}`);
      }

      const json = (await response.json()) as { embeddings: number[][] };
      return json.embeddings;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
