/**
 * EmbeddingProvider Interface (#1105)
 *
 * Abstracts text-embedding backends so VectorRerankStage can swap providers
 * without code changes. Two concrete implementations ship in Phase 1b:
 *   - OpenAIEmbeddingProvider  — text-embedding-3-small (1536 dim)
 *   - SelfHostedEmbeddingProvider — multilingual-e5-large (1024 dim), future
 *   - MockEmbeddingProvider    — deterministic hash-based, tests only
 */

/** DI injection token for the active embedding provider. */
export const EMBEDDING_PROVIDER = 'EMBEDDING_PROVIDER';

export interface EmbeddingProvider {
  /**
   * Embed a single text string.
   * Returns an empty array when the provider is not configured (no API key).
   */
  embed(text: string): Promise<number[]>;

  /**
   * Embed multiple texts in a single API call (batch).
   * Implementations may split batches to respect API limits.
   * Returns empty arrays for any text when the provider is not configured.
   */
  embedBatch(texts: string[]): Promise<number[][]>;

  /** Number of dimensions in the output vector (e.g. 1536, 1024). */
  getDimensions(): number;

  /** Human-readable model identifier (e.g. 'text-embedding-3-small'). */
  getModelName(): string;

  /** False when the provider has no API key and will return empty vectors. */
  isAvailable(): boolean;
}
