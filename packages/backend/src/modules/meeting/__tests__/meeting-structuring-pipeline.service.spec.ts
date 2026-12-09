import { ConfigService } from '@nestjs/config';
import { MeetingSession } from '../../../entities/meeting-session.entity';
import { RedisConfigService } from '../../../common/config/redis.config';
import { CreditService } from '../../credit/credit.service';
import { UserAiKeyService } from '../../ai/services/user-ai-key.service';
import { LayoutService } from '../../ai/layout/layout.service';
import { MeetingStructuringPipelineService } from '../meeting-structuring-pipeline.service';
import type { IMeetingSessionRepository } from '../repositories/meeting-session.repository.interface';
import { TranscriptBufferService } from '../transcript-buffer.service';
import { StructuringService } from '../structuring/structuring.service';
import { StructuringContextService } from '../structuring/structuring-context.service';
import { ContextRetrievalPipelineService } from '../structuring/context-retrieval/context-retrieval-pipeline.service';
import { MeetingContextWorkingSetService } from '../structuring/context-retrieval/working-set.service';
import { KEY_TTL_SECONDS } from '../structuring/redis-keys';
import { NodeDedupProvenanceService } from '../structuring/structuring-dedup-provenance.service';

describe('MeetingStructuringPipelineService', () => {
  const persist = async () => true;
  const makeService = (overrides: {
    structurize?: jest.Mock;
    layoutService?: Record<string, unknown>;
    redis?: Record<string, jest.Mock>;
    transcriptBufferService?: Partial<TranscriptBufferService>;
    config?: Record<string, string>;
    language?: string;
  } = {}) => {
    const redis = overrides.redis ?? {
      set: jest.fn(async () => 'OK'),
      get: jest.fn(async () => null),
      incr: jest.fn(async () => 1),
      expire: jest.fn(async () => 1),
      del: jest.fn(async () => 1),
    };
    const structurize =
      overrides.structurize ??
      jest.fn(async () => ({
        reasoning: 'test',
        additions: [
          {
            id: 'node-1',
            type: 'node',
            data: { label: 'Action item' },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'mindmap',
      }));
    const layoutService = {
      applyLayout: jest.fn(() => ({
        nodes: [{ id: 'node-1', x: 0, y: 0, width: 180, height: 72 }],
        edges: [],
        bounds: { x: 0, y: 0, width: 180, height: 72 },
        metadata: { algorithm: 'test', computeTimeMs: 0 },
      })),
      applyLayoutForDiagramType: jest.fn(() => ({
        nodes: [{ id: 'node-1', x: 99, y: 99, width: 180, height: 72 }],
        edges: [],
        bounds: { x: 99, y: 99, width: 180, height: 72 },
        metadata: { algorithm: 'radial', computeTimeMs: 0 },
      })),
      ...overrides.layoutService,
    };

    const session = new MeetingSession();
    session.language = overrides.language ?? 'ko';
    const sessionRepo = {
      findOne: jest.fn(async () => session),
    } satisfies Pick<IMeetingSessionRepository, 'findOne'>;

    const service = new MeetingStructuringPipelineService(
      sessionRepo as unknown as IMeetingSessionRepository,
      { structurize } as unknown as StructuringService,
      {
        buildCompressedTree: jest.fn(() => ({ nodes: [], edges: [] })),
      } as unknown as StructuringContextService,
      {
        retrieve: jest.fn(async () => []),
      } as unknown as ContextRetrievalPipelineService,
      {
        addActivity: jest.fn(async () => undefined),
      } as unknown as MeetingContextWorkingSetService,
      {
        markTriggered: jest.fn(async () => undefined),
        flushBuffer: jest.fn(async () => ({ id: 'batch-1', text: 'one two three' })),
        completeFlushedBuffer: jest.fn(async () => undefined),
        getOverlapContext: jest.fn(async () => undefined),
        ...overrides.transcriptBufferService,
      } as unknown as TranscriptBufferService,
      {
        deductCredits: jest.fn(async () => undefined),
      } as unknown as CreditService,
      {
        getDecryptedKey: jest.fn(async () => null),
      } as unknown as UserAiKeyService,
      layoutService as unknown as LayoutService,
      {
        getClient: jest.fn(() => redis),
      } as unknown as RedisConfigService,
      {
        get: jest.fn((key: string, defaultValue?: string) => {
          const fallback =
            key === 'STRUCTURING_V2_ENABLED' || key === 'STRUCTURING_CONTEXT_ENABLED'
              ? 'false'
              : defaultValue;
          return overrides.config?.[key] ?? fallback;
        }),
      } as unknown as ConfigService,
      undefined as unknown as NodeDedupProvenanceService,
    );

    return { service, redis, sessionRepo, structurize, layoutService };
  };

  it.each([false, true])('forwards English to live and final prompts independently of context (V2=%s)', async v2Enabled => {
    const { service, structurize } = makeService({
      language: 'en',
      config: { STRUCTURING_V2_ENABLED: String(v2Enabled), STRUCTURING_CONTEXT_ENABLED: 'false' },
    });
    const params = { sessionId: 'sess-1', userId: 'user-1', existingNodes: [], existingEdges: [], mindmapMode: true };

    await service.run(params, persist);
    await service.flushPendingOnEnd(params, persist);

    const context = v2Enabled ? expect.objectContaining({ language: 'en' }) : undefined;
    expect(structurize).toHaveBeenCalledTimes(2);
    expect(structurize).toHaveBeenNthCalledWith(1, 'one two three', [], [], undefined, undefined, true, context, 'en');
    expect(structurize).toHaveBeenNthCalledWith(2, 'one two three', [], [], undefined, undefined, true, context, 'en');
  });

  it('keeps the claim and committed visual progress intact if live generation or persistence fails', async () => {
    const batch = { id: 'batch-1', text: 'one two three' };
    const completeFlushedBuffer = jest.fn(async () => undefined);
    const { service, redis, structurize } = makeService({ transcriptBufferService: { completeFlushedBuffer } });
    const commit = jest.fn(async (_result: unknown, _batchId: string) => true)
      .mockRejectedValueOnce(new Error('Database unavailable'));
    const params = { sessionId: 'sess-1', userId: 'user-1', existingNodes: [], existingEdges: [] };
    structurize.mockRejectedValueOnce(new Error('Model unavailable'));

    await expect(service.run(params, commit)).rejects.toThrow('Model unavailable');
    await expect(service.run(params, commit)).rejects.toThrow('Database unavailable');
    expect(completeFlushedBuffer).not.toHaveBeenCalled();
    expect(redis.incr).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalledWith('meeting:visual-last-commit:sess-1', expect.anything(), 'EX', expect.anything());

    await expect(service.run(params, commit)).resolves.toHaveProperty('additions');
    expect(commit).toHaveBeenNthCalledWith(2, expect.any(Object), 'batch-1', undefined, []);
    expect(completeFlushedBuffer).toHaveBeenCalledWith('sess-1', batch);
    expect(commit.mock.invocationCallOrder[1]).toBeLessThan(completeFlushedBuffer.mock.invocationCallOrder[0]!);
  });

  it('retains final pending facts and the same claim when a durable commit must be retried', async () => {
    const completeFlushedBuffer = jest.fn(async () => undefined);
    const { service, redis, structurize } = makeService({ transcriptBufferService: { completeFlushedBuffer } });
    const pendingKey = 'meeting:visual-pending-facts:sess-1';
    (redis.get as jest.Mock).mockImplementation(async (key: string) =>
      key === pendingKey ? '[{"text":"pending decision recap"}]' : null,
    );
    const commit = jest.fn(async (_result: unknown, _batchId: string, _pendingId?: string) => true)
      .mockRejectedValueOnce(new Error('Database unavailable'));
    const params = { sessionId: 'sess-1', userId: 'user-1', existingNodes: [], existingEdges: [] };

    await expect(service.flushPendingOnEnd(params, commit)).rejects.toThrow('Database unavailable');
    expect(redis.del).not.toHaveBeenCalledWith(pendingKey);
    expect(completeFlushedBuffer).not.toHaveBeenCalled();

    await expect(service.flushPendingOnEnd(params, commit)).resolves.toBe(true);
    expect(structurize.mock.calls.map(args => args[0])).toEqual([
      'one two three\npending decision recap', 'one two three\npending decision recap',
    ]);
    expect(commit.mock.calls.map(args => args[1])).toEqual(['batch-1', 'batch-1']);
    expect(commit.mock.calls[1]?.[2]).toMatch(/^pending-/);
    expect(redis.del).toHaveBeenCalledWith(pendingKey);
    expect(completeFlushedBuffer).toHaveBeenCalledWith('sess-1', { id: 'batch-1', text: 'one two three' });
  });

  it('refreshes TTL on the structuring run counter after a successful run', async () => {
    const { service, redis, sessionRepo } = makeService();

    const result = await service.run({
      sessionId: 'sess-1',
      userId: 'user-1',
      existingNodes: [],
      existingEdges: [],
    }, persist);

    expect(sessionRepo.findOne).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      select: { language: true },
    });
    expect(redis.incr).toHaveBeenCalledWith('meeting:structuring-runs:sess-1');
    expect(redis.expire).toHaveBeenCalledWith('meeting:structuring-runs:sess-1', KEY_TTL_SECONDS);
    expect(result).toMatchObject({
      additions: [
        {
          id: 'node-1',
          data: {
            position: { x: 0, y: 0 },
            width: 180,
            height: 72,
          },
        },
      ],
    });
  });

  it('maps legacy mindmapMode to decision-tree layout instead of radial mindmap layout', async () => {
    const { service, structurize, layoutService } = makeService({
      structurize: jest.fn(async () => ({
        reasoning: 'decision tree',
        additions: [
          { id: 'node-1', type: 'node', data: { label: '결정', role: 'decision' } },
          { id: 'node-2', type: 'node', data: { label: '액션', role: 'action' } },
          {
            id: 'edge-1',
            type: 'edge',
            data: { source: 'node-1', target: 'node-2', edgeType: 'smoothstep' },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
      })),
      layoutService: {
        applyLayout: jest.fn(() => ({
          nodes: [
            { id: 'node-1', x: 0, y: 0, width: 180, height: 72 },
            { id: 'node-2', x: 0, y: 160, width: 180, height: 72 },
          ],
          edges: [],
          bounds: { x: 0, y: 0, width: 180, height: 232 },
          metadata: { algorithm: 'tree', computeTimeMs: 1 },
        })),
        applyLayoutForDiagramType: jest.fn(),
      },
    });

    const result = await service.run({
      sessionId: 'sess-1',
      userId: 'user-1',
      existingNodes: [],
      existingEdges: [],
      mindmapMode: true,
    }, persist);

    expect(structurize).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Array),
      expect.any(Array),
      undefined,
      undefined,
      true,
      undefined,
      'ko',
    );
    expect(layoutService.applyLayout).toHaveBeenCalledWith(
      expect.any(Array),
      expect.any(Array),
      'tree',
    );
    expect(layoutService.applyLayoutForDiagramType).not.toHaveBeenCalled();
    expect(result).toMatchObject({ detectedStrategy: 'decision-tree' });
  });

  it('anchors decision-tree layout to existing parent nodes and leaves edge sides dynamic by default', async () => {
    const applyLayout = jest.fn((nodes: Array<{ id: string; x: number; y: number; width: number; height: number }>, edges: Array<{ id: string; fromNode: string; toNode: string }>) => {
      expect(nodes.map(n => n.id)).toEqual(['parent-1', 'node-2']);
      expect(edges.map(e => e.id)).toEqual(['edge-1']);
      return {
        nodes: [
          { id: 'parent-1', x: 0, y: 0, width: 200, height: 80 },
          { id: 'node-2', x: 0, y: 180, width: 220, height: 80 },
        ],
        edges: [
          { id: 'edge-1', fromNode: 'parent-1', toNode: 'node-2', fromSide: 'bottom', toSide: 'top' },
        ],
        bounds: { x: 0, y: 0, width: 220, height: 260 },
        metadata: { algorithm: 'tree', computeTimeMs: 1 },
      };
    });
    const { service } = makeService({
      structurize: jest.fn(async () => ({
        reasoning: 'append child',
        additions: [
          { id: 'node-2', type: 'node', data: { label: '새 액션', role: 'action' } },
          {
            id: 'edge-1',
            type: 'edge',
            data: { source: 'parent-1', target: 'node-2', edgeType: 'smoothstep', relation: 'parent-child' },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
      })),
      layoutService: {
        applyLayout,
        applyLayoutForDiagramType: jest.fn(),
      },
    });

    const result = await service.run({
      sessionId: 'sess-1',
      userId: 'user-1',
      existingNodes: [
        { id: 'parent-1', position: { x: 500, y: 300 }, width: 200, height: 80 },
      ],
      existingEdges: [],
      mindmapMode: true,
    }, persist);

    expect(result).toBeTruthy();
    expect(result).not.toHaveProperty('skipped');
    if (!result || 'skipped' in result) throw new Error('expected structuring result');

    expect(result.additions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'node-2',
        data: expect.objectContaining({
          position: { x: 500, y: 480 },
        }),
      }),
      expect.objectContaining({
        id: 'edge-1',
        data: expect.objectContaining({
          toEnd: 'arrow',
          edgeType: 'smoothstep',
          relation: 'parent-child',
        }),
      }),
    ]));
    const edge = result.additions.find(a => a.id === 'edge-1');
    expect(edge?.data).not.toHaveProperty('fromSide');
    expect(edge?.data).not.toHaveProperty('toSide');
  });

  it('passes overlap transcript context into the visual commit prompt context', async () => {
    const structurize = jest.fn(async () => ({
      reasoning: 'commit',
      additions: [
        { id: 'node-1', type: 'node', data: { label: '결정', role: 'decision' } },
      ],
      modifications: [],
      removals: [],
      detectedStrategy: 'decision-tree',
      commitAction: 'create',
      processedUntilMs: 12_000,
    }));
    const { service } = makeService({
      structurize,
      config: {
        STRUCTURING_V2_ENABLED: 'true',
        STRUCTURING_CONTEXT_ENABLED: 'true',
        MEETING_VISUAL_DEBOUNCE_MS: '15000',
      },
      transcriptBufferService: {
        getOverlapContext: jest.fn(async () => '- earlier unfinished sentence'),
      },
    });

    await service.run({
      sessionId: 'sess-1',
      userId: 'user-1',
      existingNodes: [],
      existingEdges: [],
      mindmapMode: true,
    }, persist);

    expect(structurize).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Array),
      expect.any(Array),
      undefined,
      undefined,
      true,
      expect.objectContaining({
        overlapContext: '- earlier unfinished sentence',
        visualCommitPolicy: {
          debounceMs: 15_000,
          overlapWindowMs: 30_000,
          overlapSegmentLimit: 5,
        },
      }),
      'ko',
    );
  });

  it('stores cursor and pending facts but skips canvas mutations for pending visual commits', async () => {
    const { service, redis, layoutService } = makeService({
      structurize: jest.fn(async () => ({
        reasoning: 'not enough meaning yet',
        additions: [
          { id: 'node-pending', type: 'node', data: { label: 'raw partial sentence' } },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
        processedUntilTranscriptId: 'tr-42',
        processedUntilMs: 42_000,
        commitAction: 'pending',
        pendingFacts: [{ text: 'partial sentence', confidence: 0.4 }],
      })),
    });

    const result = await service.run({
      sessionId: 'sess-1',
      userId: 'user-1',
      existingNodes: [],
      existingEdges: [],
      mindmapMode: true,
    }, persist);

    expect(result).toEqual({ skipped: 'pendingVisualCommit' });
    expect(redis.set).toHaveBeenCalledWith(
      'meeting:visual-cursor:sess-1',
      JSON.stringify({
        processedUntilTranscriptId: 'tr-42',
        processedUntilMs: 42_000,
        commitAction: 'pending',
      }),
      'EX',
      7_200,
    );
    expect(redis.set).toHaveBeenCalledWith(
      'meeting:visual-pending-facts:sess-1',
      JSON.stringify([{ text: 'partial sentence', confidence: 0.4 }]),
      'EX',
      7_200,
    );
    expect(layoutService.applyLayout).not.toHaveBeenCalled();
  });

  // Echo filter test removed — filter disabled (Korean morphology false positives)

  it('debounces non-meaning visual commits when a recent commit already happened', async () => {
    const now = 1_778_632_000_000;
    const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const redis = {
      set: jest.fn(async () => 'OK'),
      get: jest.fn(async (key: string) =>
        key === 'meeting:visual-last-commit:sess-1' ? String(now - 5_000) : null,
      ),
      incr: jest.fn(async () => 1),
      expire: jest.fn(async () => 1),
      del: jest.fn(async () => 1),
    };
    const { service, layoutService } = makeService({
      redis,
      structurize: jest.fn(async () => ({
        reasoning: 'supporting detail only',
        additions: [
          {
            id: 'node-evidence',
            type: 'node',
            data: {
              label: '추가 근거',
              text: '짧은 보충 설명',
              role: 'evidence',
              diagramRole: 'evidence',
            },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
        commitAction: 'create',
      })),
    });

    try {
      const result = await service.run({
        sessionId: 'sess-1',
        userId: 'user-1',
        existingNodes: [],
        existingEdges: [],
        mindmapMode: true,
      }, persist);

      expect(result).toEqual({ skipped: 'pendingVisualCommit' });
      expect(redis.get).toHaveBeenCalledWith('meeting:visual-last-commit:sess-1');
      expect(redis.set).toHaveBeenCalledWith(
        'meeting:visual-pending-facts:sess-1',
        expect.stringContaining('debounceWindow'),
        'EX',
        7_200,
      );
      expect(layoutService.applyLayout).not.toHaveBeenCalled();
    } finally {
      dateSpy.mockRestore();
    }
  });

  it('allows meaning events through the debounce window and records the commit timestamp', async () => {
    const now = 1_778_632_000_000;
    const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const redis = {
      set: jest.fn(async () => 'OK'),
      get: jest.fn(async (key: string) =>
        key === 'meeting:visual-last-commit:sess-1' ? String(now - 5_000) : null,
      ),
      incr: jest.fn(async () => 1),
      expire: jest.fn(async () => 1),
      del: jest.fn(async () => 1),
    };
    const { service, layoutService } = makeService({
      redis,
      structurize: jest.fn(async () => ({
        reasoning: 'decision detected',
        additions: [
          {
            id: 'node-decision',
            type: 'node',
            data: {
              label: 'MVP 우선',
              text: 'MVP 범위를 우선하기로 결정',
              role: 'decision',
              diagramRole: 'decision',
            },
          },
        ],
        modifications: [],
        removals: [],
        detectedStrategy: 'decision-tree',
        commitAction: 'create',
      })),
    });

    try {
      const result = await service.run({
        sessionId: 'sess-1',
        userId: 'user-1',
        existingNodes: [],
        existingEdges: [],
        mindmapMode: true,
      }, persist);

      expect(result).toMatchObject({ detectedStrategy: 'decision-tree' });
      expect(layoutService.applyLayout).toHaveBeenCalled();
      expect(redis.set).toHaveBeenCalledWith(
        'meeting:visual-last-commit:sess-1',
        String(now),
        'EX',
        7_200,
      );
    } finally {
      dateSpy.mockRestore();
    }
  });
});
