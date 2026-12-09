/**
 * ContextRetrievalPipelineService Integration Tests (#1104 + #1105)
 *
 * Tests the full pipeline: WorkingSet → BM25 → PronounFallback → VectorRerank
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ContextRetrievalPipelineService } from '../context-retrieval-pipeline.service';
import { MeetingContextWorkingSetService } from '../working-set.service';
import { BM25IndexService } from '../bm25-index.service';
import { PronounFallbackService } from '../pronoun-fallback.service';
import { EMBEDDING_PROVIDER } from '../../embedding/embedding-provider.interface';
import { MockEmbeddingProvider } from '../../embedding/mock-embedding.provider';
import { EmbeddingCacheService } from '../../embedding/embedding-cache.service';
import { CanvasSnapshot, RetrievalSessionContext } from '../context-retrieval.interface';

// In-memory embedding cache for tests (no Redis dependency)
const mockEmbeddingCache = {
  getOrComputeBatch: async (texts: string[], provider): any => provider.embedBatch(texts),
  getOrCompute: async (text: string, provider): any => (await provider.embedBatch([text]))[0],
};

const makeCanvas = (labels: Record<string, string>): CanvasSnapshot => ({
  nodes: Object.entries(labels).map(([id, label]) => ({ id, data: { label } })),
  edges: [],
});

const defaultCtx: RetrievalSessionContext = {
  recentActivity: [],
  reasoningHistory: [],
  runIndex: 0,
  previousStrategy: null,
};

describe('ContextRetrievalPipelineService', () => {
  let pipeline: ContextRetrievalPipelineService;
  let workingSetService: jest.Mocked<MeetingContextWorkingSetService>;

  const mockConfigService = {
    get: jest.fn((key: string, def): string => {
      if (key === 'MEETING_CONTEXT_LEX_FIRST_ENABLED') return 'true';
      if (key === 'MEETING_CONTEXT_SEMANTIC_RERANKING_ENABLED') return 'false';
      return def;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContextRetrievalPipelineService,
        BM25IndexService,
        PronounFallbackService,
        { provide: EMBEDDING_PROVIDER, useClass: MockEmbeddingProvider },
        { provide: EmbeddingCacheService, useValue: mockEmbeddingCache },
        {
          provide: MeetingContextWorkingSetService,
          useValue: {
            getRecent: jest.fn().mockResolvedValue([]),
            addActivity: jest.fn().mockResolvedValue(undefined),
          },
        },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    pipeline = module.get<ContextRetrievalPipelineService>(ContextRetrievalPipelineService);
    workingSetService = module.get(MeetingContextWorkingSetService);
  });

  describe('retrieve — basic BM25', () => {
    it('should return relevant node IDs for keyword query', async () => {
      const canvas = makeCanvas({
        login: '로그인 플로우',
        db: '데이터베이스',
        api: 'API 게이트웨이',
        auth: '인증 시스템',
      });

      const result = await pipeline.retrieve(
        'session-1',
        '로그인 플로우에서 JWT 인증 처리',
        canvas,
        defaultCtx,
      );

      expect(result).toContain('login');
      expect(result).toContain('auth');
      expect(result.length).toBeLessThanOrEqual(15);
    });

    it('should return empty array when canvas is empty', async () => {
      const result = await pipeline.retrieve(
        's1',
        'any text',
        { nodes: [], edges: [] },
        defaultCtx,
      );
      expect(result).toEqual([]);
    });
  });

  describe('retrieve — working set boost', () => {
    it('should include recently-active nodes even when not in query', async () => {
      workingSetService.getRecent.mockResolvedValue(['deploy']);

      const canvas = makeCanvas({
        login: '로그인',
        deploy: '배포 파이프라인',
        db: '데이터베이스',
      });

      const result = await pipeline.retrieve('s1', '로그인 로직', canvas, defaultCtx);
      expect(result).toContain('deploy'); // boosted by working set
    });
  });

  describe('retrieve — pronoun fallback', () => {
    it('should boost working set nodes when demonstrative detected', async () => {
      workingSetService.getRecent.mockResolvedValue(['sprint']);

      const canvas = makeCanvas({
        sprint: '스프린트 계획',
        db: '데이터베이스',
        ci: 'CI/CD 파이프라인',
      });

      const result = await pipeline.retrieve('s1', '그거 어떻게 진행됐어요?', canvas, defaultCtx);
      expect(result).toContain('sprint');
    });
  });

  describe('retrieve — feature flag off', () => {
    it('should return empty array when MEETING_CONTEXT_LEX_FIRST_ENABLED=false', async () => {
      const disabledConfig = {
        get: jest.fn((key: string, def): string => {
          if (key === 'MEETING_CONTEXT_LEX_FIRST_ENABLED') return 'false';
          return def;
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          ContextRetrievalPipelineService,
          BM25IndexService,
          PronounFallbackService,
          { provide: EMBEDDING_PROVIDER, useClass: MockEmbeddingProvider },
          { provide: EmbeddingCacheService, useValue: mockEmbeddingCache },
          { provide: MeetingContextWorkingSetService, useValue: { getRecent: jest.fn() } },
          { provide: ConfigService, useValue: disabledConfig },
        ],
      }).compile();

      const disabledPipeline = module.get<ContextRetrievalPipelineService>(
        ContextRetrievalPipelineService,
      );
      const canvas = makeCanvas({ login: '로그인' });
      const result = await disabledPipeline.retrieve('s1', '로그인', canvas, defaultCtx);
      expect(result).toEqual([]);
    });
  });

  describe('retrieve — result limits', () => {
    it('should return at most 15 results', async () => {
      // 20 nodes all related to "process"
      const labels: Record<string, string> = {};
      for (let i = 0; i < 20; i++) labels[`n${i}`] = `process step ${i}`;

      const result = await pipeline.retrieve(
        's1',
        'process step workflow',
        makeCanvas(labels),
        defaultCtx,
      );
      expect(result.length).toBeLessThanOrEqual(15);
    });

    it('should not include duplicate node IDs', async () => {
      workingSetService.getRecent.mockResolvedValue(['login', 'login']);

      const canvas = makeCanvas({ login: '로그인', db: 'DB' });
      const result = await pipeline.retrieve('s1', '로그인', canvas, defaultCtx);

      const unique = new Set(result);
      expect(unique.size).toBe(result.length);
    });
  });

  describe('retrieve — stage error resilience', () => {
    it('should continue pipeline when a stage throws', async () => {
      workingSetService.getRecent.mockRejectedValue(new Error('Redis down'));

      const canvas = makeCanvas({ login: '로그인', db: 'DB' });
      // Should still return BM25 results despite working set failure
      const result = await pipeline.retrieve('s1', '로그인', canvas, defaultCtx);
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('retrieve — with VectorRerankStage enabled (#1105)', () => {
    it('should activate vector reranking when flag is true', async () => {
      const semanticConfig = {
        get: jest.fn((key: string, def): string => {
          if (key === 'MEETING_CONTEXT_LEX_FIRST_ENABLED') return 'true';
          if (key === 'MEETING_CONTEXT_SEMANTIC_RERANKING_ENABLED') return 'true';
          return def;
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          ContextRetrievalPipelineService,
          BM25IndexService,
          PronounFallbackService,
          { provide: EMBEDDING_PROVIDER, useClass: MockEmbeddingProvider },
          { provide: EmbeddingCacheService, useValue: mockEmbeddingCache },
          {
            provide: MeetingContextWorkingSetService,
            useValue: { getRecent: jest.fn().mockResolvedValue([]) },
          },
          { provide: ConfigService, useValue: semanticConfig },
        ],
      }).compile();

      const semanticPipeline = module.get<ContextRetrievalPipelineService>(
        ContextRetrievalPipelineService,
      );
      const canvas = makeCanvas({
        login: 'Login Flow',
        auth: 'Authentication',
        db: 'Database Schema',
        billing: 'Invoice Payment Processing',
      });

      const result = await semanticPipeline.retrieve(
        's1',
        'login authentication flow',
        canvas,
        defaultCtx,
      );
      expect(result.length).toBeGreaterThan(0);
      expect(result.length).toBeLessThanOrEqual(15);
      // login/auth should be ranked above billing (semantically closer)
      const loginIdx = result.indexOf('login');
      const billingIdx = result.indexOf('billing');
      if (billingIdx !== -1 && loginIdx !== -1) {
        expect(loginIdx).toBeLessThan(billingIdx);
      }
    });
  });
});
