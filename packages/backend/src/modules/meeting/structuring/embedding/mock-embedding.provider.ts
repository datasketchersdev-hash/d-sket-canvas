/**
 * MockEmbeddingProvider (#1105)
 *
 * Deterministic hash-based embedding for tests.
 * Returns 128-dimensional vectors where texts sharing character n-grams
 * produce higher cosine similarity — sufficient for testing pipeline logic
 * without API calls.
 *
 * Algorithm:
 *   1. Extract all character bigrams from the text
 *   2. Each bigram maps to a dimension via djb2 hash % DIMS
 *   3. Increment that dimension's count
 *   4. L2-normalize to unit length
 *
 * Usage: inject via { provide: EMBEDDING_PROVIDER, useClass: MockEmbeddingProvider }
 * in test modules. Never use in production.
 */

import { Injectable } from '@nestjs/common';
import { EmbeddingProvider } from './embedding-provider.interface';

const DIMS = 128;

function djb2(s: string): number {
  let hash = 5381;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) + hash) ^ s.charCodeAt(i);
    hash = hash >>> 0; // keep unsigned 32-bit
  }
  return hash;
}

function hashEmbed(text: string): number[] {
  const vec = new Array<number>(DIMS).fill(0);
  const lower = text.toLowerCase().replace(/\s+/g, ' ').trim();

  for (let i = 0; i < lower.length - 1; i++) {
    const bigram = `${lower[i] ?? ''}${lower[i + 1] ?? ''}`;
    const dim = djb2(bigram) % DIMS;
    vec[dim] = (vec[dim] ?? 0) + 1;
  }

  // L2 normalize
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
  if (norm === 0) return vec;
  return vec.map(x => x / norm);
}

@Injectable()
export class MockEmbeddingProvider implements EmbeddingProvider {
  isAvailable(): boolean {
    return true;
  }

  getDimensions(): number {
    return DIMS;
  }

  getModelName(): string {
    return 'mock-bigram-128d';
  }

  async embed(text: string): Promise<number[]> {
    return hashEmbed(text);
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map(hashEmbed);
  }
}
