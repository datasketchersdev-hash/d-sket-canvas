/**
 * VectorRerankStage Unit Tests (#1105)
 *
 * Uses MockEmbeddingProvider (no API calls) + in-memory EmbeddingCacheService mock.
 */

import { VectorRerankStage } from '../../context-retrieval/stages/vector-rerank.stage';
import { MockEmbeddingProvider } from '../mock-embedding.provider';
import { StageInput } from '../../context-retrieval/context-retrieval.interface';

// Minimal EmbeddingCacheService mock that embeds inline (no Redis)
class InMemoryEmbeddingCache {
  private cache = new Map<string, number[]>();

  async getOrComputeBatch(texts: string[], provider: MockEmbeddingProvider): Promise<number[][]> {
    const results: number[][] = [];
    for (const text of texts) {
      if (!this.cache.has(text)) {
        const [vec] = await provider.embedBatch([text]);
        this.cache.set(text, vec);
      }
      results.push(this.cache.get(text)!);
    }
    return results;
  }
}

const makeInput = (partial: Partial<StageInput> = {}): StageInput => ({
  transcript: 'login flow authentication',
  canvas: {
    nodes: [
      { id: 'login', data: { label: 'Login Flow' } },
      { id: 'db', data: { label: 'Database Schema' } },
      { id: 'auth', data: { label: 'Authentication Service' } },
      { id: 'unrelated', data: { label: 'Billing Invoice PDF' } },
    ],
    edges: [],
  },
  sessionCtx: { recentActivity: [], reasoningHistory: [], runIndex: 0, previousStrategy: null },
  candidates: [],
  ...partial,
});

describe('VectorRerankStage', () => {
  let provider: MockEmbeddingProvider;
  let cache: InMemoryEmbeddingCache;

  beforeEach(() => {
    provider = new MockEmbeddingProvider();
    cache = new InMemoryEmbeddingCache();
  });

  describe('enabled=false', () => {
    it('should be disabled and pass-through', async () => {
      const stage = new VectorRerankStage(provider, cache as any, false);
      expect(stage.enabled).toBe(false);
    });
  });

  describe('enabled=true, provider available', () => {
    let stage: VectorRerankStage;

    beforeEach(() => {
      stage = new VectorRerankStage(provider, cache as any, true);
    });

    it('should be enabled when provider is available', () => {
      expect(stage.enabled).toBe(true);
    });

    it('should add debug.vector scores to candidates', async () => {
      const input = makeInput({
        candidates: [{ nodeId: 'login', score: 3.0, source: 'BM25Stage' }],
      });

      const result = await stage.process(input);
      const login = result.candidates.find(c => c.nodeId === 'login');
      expect(login?.debug?.vector).toBeDefined();
      expect(login?.debug?.vector).toBeGreaterThan(0);
    });

    it('should re-rank — login/auth should score above unrelated', async () => {
      const result = await stage.process(makeInput());
      const scores = Object.fromEntries(result.candidates.map(c => [c.nodeId, c.score]));

      // login and auth share character bigrams with "login authentication"
      expect(scores['login'] ?? 0).toBeGreaterThan(scores['unrelated'] ?? 0);
      expect(scores['auth'] ?? 0).toBeGreaterThan(scores['unrelated'] ?? 0);
    });

    it('should include source tag "+Vector" for existing candidates', async () => {
      const input = makeInput({
        candidates: [{ nodeId: 'login', score: 2.0, source: 'BM25Stage' }],
      });
      const result = await stage.process(input);
      const login = result.candidates.find(c => c.nodeId === 'login');
      expect(login?.source).toContain('Vector');
    });

    it('should discover new nodes via semantic similarity (SIM_THRESHOLD)', async () => {
      // Start with empty candidates — VectorRerankStage should discover relevant nodes
      const result = await stage.process(makeInput({ candidates: [] }));
      // Should find at least some nodes (login/auth are semantically related to query)
      expect(result.candidates.length).toBeGreaterThan(0);
    });

    it('should handle empty transcript gracefully', async () => {
      jest.spyOn(provider, 'embed').mockResolvedValue([]);
      const result = await stage.process(makeInput({ transcript: '' }));
      // Empty vector from provider → pass-through (no re-rank)
      expect(result.candidates).toEqual(makeInput({ transcript: '' }).candidates);
    });

    it('should preserve prior candidates not in canvas', async () => {
      const input = makeInput({
        candidates: [{ nodeId: 'ghost-node', score: 1.0, source: 'WorkingSet' }],
      });
      const result = await stage.process(input);
      // ghost-node is not in canvas.nodes, so vector stage can't score it
      // but it should remain in candidates (from the existing set perspective,
      // we only update nodes that exist in canvas)
      const ghost = result.candidates.find(c => c.nodeId === 'ghost-node');
      // ghost-node not in canvas.nodes → VectorRerankStage doesn't know its sim score
      // → it stays in existing with score re-computed as PRIOR_WEIGHT * (1.0/max_prior)
      // Actually since ghost has score 1.0 and is in existing map, it gets re-scored
      // with VECTOR_WEIGHT * 0 + PRIOR_WEIGHT * (1.0/1.0) = 0.3
      expect(ghost).toBeDefined();
    });
  });

  describe('provider not available', () => {
    it('should be disabled when provider.isAvailable() returns false', () => {
      const unavailableProvider = { ...provider, isAvailable: () => false };
      const stage = new VectorRerankStage(unavailableProvider as any, cache as any, true);
      expect(stage.enabled).toBe(false);
    });
  });
});
