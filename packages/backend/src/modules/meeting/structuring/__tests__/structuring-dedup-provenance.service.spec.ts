/**
 * NodeDedupProvenanceService Unit Tests (#1144)
 *
 * Covers:
 *   - Embedding provider unavailable → dedup disabled, result unchanged
 *   - NODE_DEDUP_ENABLED=false → dedup disabled
 *   - No existing nodes → result unchanged
 *   - No node additions → result unchanged
 *   - Similarity below threshold → no dedup
 *   - Similarity at/above threshold → addition converted to modification
 *   - Provenance fields: mentionCount, firstMentionedAt, lastMentionedAt, mentions
 *   - firstMentionedAt preserved when merging a second time
 *   - mentionCount accumulates across merges
 *   - Edge additions are NOT deduped (only nodes)
 *   - LLM summary failure → fallback concatenation used
 *   - Embedding batch failure → dedup skipped gracefully
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  NodeDedupProvenanceService,
  NodeProvenance,
} from '../structuring-dedup-provenance.service';
import { EMBEDDING_PROVIDER } from '../embedding/embedding-provider.interface';
import { EmbeddingCacheService } from '../embedding/embedding-cache.service';
import { StructuringResult } from '../structuring-strategy.interface';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeConfig(overrides: Record<string, string | undefined> = {}): ConfigService {
  return {
    get: jest.fn((key: string, defaultVal?): unknown => overrides[key] ?? defaultVal),
  } as unknown as ConfigService;
}

function baseResult(): StructuringResult {
  return {
    additions: [],
    modifications: [],
    removals: [],
    detectedStrategy: 'hybrid',
  };
}

function nodeAddition(id: string, label: string, text = '') {
  return {
    id,
    type: 'node' as const,
    data: { label, text },
  };
}

function edgeAddition(id: string) {
  return {
    id,
    type: 'edge' as const,
    data: { source: 'n1', target: 'n2' },
  };
}

function existingNode(id: string, text: string, provenance: Partial<NodeProvenance> = {}) {
  return { id, text, ...provenance };
}

/** Build a unit vector for a given seed value (deterministic). */
function unitVec(seed: number, dims = 4): number[] {
  const v = Array.from({ length: dims }, (_, i) => Math.sin(seed + i));
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return v.map(x => x / norm);
}

// ─── Mock factory ─────────────────────────────────────────────────────────────

type Spy<T> = jest.SpyInstance<T, never[]>;

async function buildService(opts: {
  configOverrides?: Record<string, string | undefined>;
  embeddingAvailable?: boolean;
  /** Maps text → unit vector seed for deterministic cosine similarity */
  vecMap?: Map<string, number>;
  anthropicThrow?: boolean;
  anthropicSummary?: string;
  embeddingThrow?: boolean;
}): Promise<{ service: NodeDedupProvenanceService; mockAnthropicCreate: Spy<Promise<unknown>> }> {
  const {
    configOverrides = {},
    embeddingAvailable = true,
    vecMap = new Map(),
    anthropicThrow = false,
    anthropicSummary = 'merged summary',
    embeddingThrow = false,
  } = opts;

  // Mock embedding provider
  const mockEmbedding = {
    isAvailable: jest.fn().mockReturnValue(embeddingAvailable),
    embed: jest.fn(),
    embedBatch: jest.fn().mockImplementation(async (texts: string[]) => {
      return texts.map(t => {
        const seed = vecMap.get(t) ?? 0;
        return unitVec(seed);
      });
    }),
    getDimensions: jest.fn().mockReturnValue(4),
    getModelName: jest.fn().mockReturnValue('mock'),
  };

  // Mock embedding cache — pass through to provider
  const mockCache = {
    getOrComputeBatch: jest
      .fn()
      .mockImplementation(async (texts: string[], provider): typeof mockEmbedding => {
        if (embeddingThrow) throw new Error('Redis unavailable');
        return provider.embedBatch(texts);
      }),
    getOrCompute: jest.fn(),
    invalidate: jest.fn(),
  };

  // Mock Anthropic SDK (patched on module level via jest.mock / factory)
  const mockCreate = jest.fn().mockImplementation(async () => {
    if (anthropicThrow) throw new Error('LLM timeout');
    return {
      content: [{ type: 'text', text: anthropicSummary }],
    };
  });

  // Patch @anthropic-ai/sdk to return a client whose messages.create is mocked
  jest.mock('@anthropic-ai/sdk', () => {
    return {
      default: jest.fn().mockImplementation(() => ({
        messages: { create: mockCreate },
      })),
    };
  });

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      NodeDedupProvenanceService,
      { provide: EMBEDDING_PROVIDER, useValue: mockEmbedding },
      { provide: EmbeddingCacheService, useValue: mockCache },
      { provide: ConfigService, useValue: makeConfig(configOverrides) },
    ],
  }).compile();

  const service = module.get<NodeDedupProvenanceService>(NodeDedupProvenanceService);

  return { service, mockAnthropicCreate: mockCreate as unknown as Spy<Promise<unknown>> };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('NodeDedupProvenanceService', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  // ── Disabled paths ────────────────────────────────────────────────────────

  describe('disabled when embedding unavailable', () => {
    it('should return result unchanged when embedding provider is unavailable', async () => {
      const { service } = await buildService({ embeddingAvailable: false });
      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Project Alpha')],
      };
      const out = await service.apply(
        result,
        [existingNode('e1', 'Project Alpha')],
        'transcript',
        0,
      );
      expect(out.additions).toHaveLength(1);
      expect(out.modifications).toHaveLength(0);
    });
  });

  describe('disabled via NODE_DEDUP_ENABLED=false', () => {
    it('should return result unchanged when disabled by env var', async () => {
      const { service } = await buildService({ configOverrides: { NODE_DEDUP_ENABLED: 'false' } });
      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Project Alpha')],
      };
      const out = await service.apply(
        result,
        [existingNode('e1', 'Project Alpha')],
        'transcript',
        0,
      );
      // enabled=false → skip even if embedding provider is available
      expect(out).toBe(result); // same object reference
    });
  });

  describe('no-op conditions', () => {
    it('should return result unchanged when no existing nodes', async () => {
      const { service } = await buildService({});
      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Alpha')],
      };
      const out = await service.apply(result, [], 'transcript', 0);
      expect(out).toBe(result);
    });

    it('should return result unchanged when no node additions', async () => {
      const { service } = await buildService({});
      const result = {
        ...baseResult(),
        additions: [edgeAddition('e1')],
      };
      const out = await service.apply(result, [existingNode('n1', 'Alpha')], 'transcript', 0);
      expect(out).toBe(result);
    });
  });

  // ── Similarity below threshold ─────────────────────────────────────────────

  describe('similarity below threshold', () => {
    it('should not dedup when best similarity is below threshold', async () => {
      // Seed 1 and seed 99 produce very different unit vectors
      const vecMap = new Map([
        ['Project Alpha', 1], // existing node
        ['Zephyr Turbine', 99], // new addition — very different
      ]);
      const { service } = await buildService({
        configOverrides: { NODE_DEDUP_SIM_THRESHOLD: '0.92' },
        vecMap,
      });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Zephyr Turbine')],
      };
      const out = await service.apply(
        result,
        [existingNode('e1', 'Project Alpha')],
        'transcript',
        0,
      );
      expect(out.additions).toHaveLength(1);
      expect(out.modifications).toHaveLength(0);
    });
  });

  // ── Similarity at/above threshold ──────────────────────────────────────────

  describe('similarity at threshold — dedup triggered', () => {
    it('should convert node addition to modification when similarity >= threshold', async () => {
      // Same seed → cosine similarity = 1.0 (identical vectors)
      const vecMap = new Map([
        ['Project Alpha', 42],
        ['Project Alpha', 42], // same text → same vector
      ]);
      const { service } = await buildService({
        configOverrides: { NODE_DEDUP_SIM_THRESHOLD: '0.92' },
        vecMap,
        anthropicSummary: 'Merged: Project Alpha',
      });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('new-n1', 'Project Alpha')],
      };
      const out = await service.apply(
        result,
        [existingNode('existing-e1', 'Project Alpha')],
        'about Project Alpha budget',
        1,
      );

      expect(out.additions).toHaveLength(0);
      expect(out.modifications).toHaveLength(1);

      const mod = out.modifications[0];
      expect(mod.id).toBe('existing-e1');
      const updates = mod.updates as unknown as NodeProvenance;
      expect(updates.mentionCount).toBe(1);
      expect(updates.firstMentionedAt).toBeDefined();
      expect(updates.lastMentionedAt).toBeDefined();
      expect(updates.mentions).toHaveLength(1);
      expect(updates.mentions[0].round).toBe(1);
      expect(updates.mentions[0].snippet).toContain('Project Alpha');
    });
  });

  // ── Provenance field accumulation ─────────────────────────────────────────

  describe('provenance accumulation', () => {
    it('should increment mentionCount on each merge', async () => {
      const vecMap = new Map([['Alpha', 7]]);
      const { service } = await buildService({ vecMap, anthropicSummary: 'summary' });

      const existingWithProvenance = existingNode('e1', 'Alpha', {
        mentionCount: 2,
        firstMentionedAt: 1000,
        lastMentionedAt: 2000,
        mentions: [
          { round: 0, snippet: 'first mention', ts: 1000 },
          { round: 1, snippet: 'second mention', ts: 2000 },
        ],
      });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('n-new', 'Alpha')],
      };
      const out = await service.apply(result, [existingWithProvenance], 'third mention', 2);

      const updates = out.modifications[0].updates as unknown as NodeProvenance;
      expect(updates.mentionCount).toBe(3);
      expect(updates.firstMentionedAt).toBe(1000); // preserved
      expect(updates.mentions).toHaveLength(3);
      expect(updates.mentions[2].round).toBe(2);
      expect(updates.mentions[2].snippet).toContain('third mention');
    });

    it('should preserve firstMentionedAt from existing node', async () => {
      const vecMap = new Map([['Beta', 5]]);
      const { service } = await buildService({ vecMap });

      const existing = existingNode('e2', 'Beta', {
        mentionCount: 1,
        firstMentionedAt: 999,
        lastMentionedAt: 999,
        mentions: [{ round: 0, snippet: 'initial', ts: 999 }],
      });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('n-x', 'Beta')],
      };
      const out = await service.apply(result, [existing], 'revisit beta', 1);
      const updates = out.modifications[0].updates as unknown as NodeProvenance;
      expect(updates.firstMentionedAt).toBe(999);
      expect(updates.mentionCount).toBe(2);
    });
  });

  // ── Edge additions not deduped ────────────────────────────────────────────

  describe('edge additions are not deduped', () => {
    it('should leave edge additions in result unchanged', async () => {
      const vecMap = new Map([['Alpha', 3]]);
      const { service } = await buildService({ vecMap });

      const result = {
        ...baseResult(),
        additions: [
          nodeAddition('n1', 'Alpha'), // should dedup
          edgeAddition('edge-1'), // should NOT dedup
        ],
      };
      const out = await service.apply(result, [existingNode('e1', 'Alpha')], 'transcript', 0);
      // The node was deduped; the edge remains
      const edgeAdditions = out.additions.filter(a => a.type === 'edge');
      expect(edgeAdditions).toHaveLength(1);
      expect(edgeAdditions[0].id).toBe('edge-1');
    });
  });

  // ── LLM summary fallback ───────────────────────────────────────────────────

  describe('LLM summary failure → fallback', () => {
    it('should use text concatenation fallback when LLM throws', async () => {
      const vecMap = new Map([['Gamma', 10]]);
      const { service } = await buildService({ vecMap, anthropicThrow: true });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Gamma')],
      };
      const out = await service.apply(
        result,
        [existingNode('e1', 'Gamma')],
        'gamma ray discussion',
        0,
      );

      const updates = out.modifications[0].updates as unknown as NodeProvenance;
      // summary should be a fallback string, not undefined
      expect(typeof updates.summary).toBe('string');
      expect(updates.summary!.length).toBeGreaterThan(0);
    });
  });

  // ── Embedding failure → graceful skip ────────────────────────────────────

  describe('embedding batch failure → graceful skip', () => {
    it('should return result unchanged when embedding cache throws', async () => {
      const { service } = await buildService({ embeddingThrow: true });

      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Alpha')],
      };
      const out = await service.apply(result, [existingNode('e1', 'Alpha')], 'transcript', 0);
      // Embedding threw → result unchanged
      expect(out.additions).toHaveLength(1);
      expect(out.modifications).toHaveLength(0);
    });
  });

  // ── snippet truncation ────────────────────────────────────────────────────

  describe('snippet truncation', () => {
    it('should truncate transcript snippet to 200 characters in mention', async () => {
      const vecMap = new Map([['Delta', 11]]);
      const { service } = await buildService({ vecMap });

      const longTranscript = 'x'.repeat(500);
      const result = {
        ...baseResult(),
        additions: [nodeAddition('n1', 'Delta')],
      };
      const out = await service.apply(result, [existingNode('e1', 'Delta')], longTranscript, 0);
      const updates = out.modifications[0].updates as unknown as NodeProvenance;
      expect(updates.mentions[0].snippet.length).toBeLessThanOrEqual(200);
    });
  });
});
