import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AiService, GenerateCanvasRequest } from '../ai.service';
import { ClaudeProvider } from '../providers/claude.provider';
import { OpenAIProvider } from '../providers/openai.provider';
import { GeminiProvider } from '../providers/gemini.provider';
import { LayoutService } from '../layout';
import { PromptService } from '../prompts';
import { AiCostCalculator } from '../services/ai-cost-calculator.service';
import { User, Canvas, Subscription } from '../../../entities';
import {
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
  GenerateChunkType,
  GenerateChunk,
} from '../providers';
import { CreditService } from '../../credit/credit.service';
import { RedisConfigService } from '../../../common/config/redis.config';

/**
 * AiService Unit Tests
 *
 * Tests AI generation functionality including:
 * - Request validation
 * - Credit checking
 * - Provider selection
 * - Layout application with fallback handling
 * - Error handling
 */
describe('AiService', () => {
  let service: AiService;
  let userRepository: Repository<User>;
  let canvasRepository: Repository<Canvas>;
  let claudeProvider: ClaudeProvider;
  let layoutService: LayoutService;

  const mockUser: Partial<User> = {
    id: 'user-123',
    email: 'test@example.com',
    credits: 100,
  };

  const mockCanvas: Partial<Canvas> = {
    id: 'canvas-123',
    name: 'Test Canvas',
    nodes: [],
    edges: [],
  };

  const mockClaudeProvider = {
    name: 'claude',
    displayName: 'Claude',
    isAvailable: true,
    checkHealth: jest.fn().mockResolvedValue({ isHealthy: true }),
    estimateCredits: jest.fn().mockReturnValue({ credits: 10, confidence: 0.9 }),
    generateCanvas: jest.fn(),
  };

  const mockOpenAIProvider = {
    name: 'openai',
    displayName: 'OpenAI',
    isAvailable: false,
    checkHealth: jest.fn().mockResolvedValue({ isHealthy: false }),
    estimateCredits: jest.fn().mockReturnValue({ credits: 10, confidence: 0.9 }),
    generateCanvas: jest.fn(),
  };

  const mockLayoutService = {
    applyLayoutForDiagramType: jest.fn(),
    getAvailableAlgorithms: jest.fn().mockReturnValue(['dagre', 'force', 'grid']),
  };

  const mockPromptService = {
    getDiagramTypes: jest.fn().mockReturnValue(Object.values(DiagramType)),
    getStyles: jest.fn().mockReturnValue(Object.values(DiagramStyle)),
    getLanguages: jest.fn().mockReturnValue(Object.values(DiagramLanguage)),
  };

  const mockExecute = jest.fn().mockResolvedValue({ affected: 1 });
  const mockWhere = jest.fn().mockReturnValue({ execute: mockExecute });
  const mockSetParameter = jest.fn().mockReturnValue({ where: mockWhere });
  const mockSet = jest.fn().mockReturnValue({ setParameter: mockSetParameter });
  const mockUpdate = jest.fn().mockReturnValue({ set: mockSet });
  const mockCreateQueryBuilder = jest.fn().mockReturnValue({ update: mockUpdate });

  const mockUserRepository = {
    findOne: jest.fn(),
    createQueryBuilder: mockCreateQueryBuilder,
  };

  const mockCanvasRepository = {
    findOne: jest.fn(),
  };

  const mockSubscriptionRepository = {
    findOne: jest.fn().mockResolvedValue(null),
  };

  const mockCreditService = {
    deductCredits: jest.fn().mockResolvedValue(undefined),
    getMonthlyUsage: jest.fn().mockResolvedValue(0),
  };

  const mockConfigService = {
    get: jest
      .fn()
      .mockImplementation((key: string, defaultValue?): unknown => defaultValue ?? null),
  };

  const mockRedisClient = {
    pipeline: jest.fn().mockReturnValue({
      incr: jest.fn().mockReturnThis(),
      ttl: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 1],
        [null, -1],
      ]),
    }),
    expire: jest.fn().mockResolvedValue(1),
    decr: jest.fn().mockResolvedValue(0),
    get: jest.fn().mockResolvedValue(null),
  };

  const mockRedisConfigService = {
    getClient: jest.fn().mockReturnValue(mockRedisClient),
  };

  const mockGeminiProvider = {
    name: 'gemini',
    displayName: 'Gemini',
    isAvailable: false,
    checkHealth: jest.fn().mockResolvedValue({ isHealthy: false }),
    estimateCredits: jest.fn().mockReturnValue({ credits: 8, confidence: 0.85 }),
    generateCanvas: jest.fn(),
  };

  const mockCostCalculator = {
    getBaseCost: jest.fn().mockReturnValue(5),
    getComplexityCost: jest.fn().mockReturnValue(3),
    getStyleCost: jest.fn().mockReturnValue(2),
    calculateEstimatedTime: jest.fn().mockReturnValue(30),
    calculateCredits: jest.fn().mockReturnValue(10),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: getRepositoryToken(Canvas),
          useValue: mockCanvasRepository,
        },
        {
          provide: ClaudeProvider,
          useValue: mockClaudeProvider,
        },
        {
          provide: OpenAIProvider,
          useValue: mockOpenAIProvider,
        },
        {
          provide: LayoutService,
          useValue: mockLayoutService,
        },
        {
          provide: PromptService,
          useValue: mockPromptService,
        },
        {
          provide: getRepositoryToken(Subscription),
          useValue: mockSubscriptionRepository,
        },
        {
          provide: CreditService,
          useValue: mockCreditService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: RedisConfigService,
          useValue: mockRedisConfigService,
        },
        {
          provide: GeminiProvider,
          useValue: mockGeminiProvider,
        },
        {
          provide: AiCostCalculator,
          useValue: mockCostCalculator,
        },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
    userRepository = module.get<Repository<User>>(getRepositoryToken(User));
    canvasRepository = module.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    claudeProvider = module.get<ClaudeProvider>(ClaudeProvider);
    layoutService = module.get<LayoutService>(LayoutService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getProviderStatus', () => {
    it('should return status of all providers', async () => {
      const result = await service.getProviderStatus();

      expect(result).toHaveLength(3);
      expect(result[0].name).toBe('claude');
      expect(result[0].isAvailable).toBe(true);
      expect(result[1].name).toBe('openai');
      expect(result[1].isAvailable).toBe(false);
      expect(result[2].name).toBe('gemini');
      expect(result[2].isAvailable).toBe(false);
    });
  });

  describe('estimateCredits', () => {
    it('should estimate credits for generation request', () => {
      const request: GenerateCanvasRequest = {
        prompt: 'Create a flowchart',
        diagramType: DiagramType.FLOWCHART,
      };

      const result = service.estimateCredits(request);

      expect(result).toBeDefined();
      expect(result.credits).toBe(10);
    });
  });

  describe('generateCanvas', () => {
    const validRequest: GenerateCanvasRequest = {
      prompt: 'Create a simple flowchart',
      diagramType: DiagramType.FLOWCHART,
      style: DiagramStyle.PROFESSIONAL,
    };

    it('should validate empty prompt', async () => {
      const invalidRequest = { ...validRequest, prompt: '' };
      const generator = service.generateCanvas('user-123', invalidRequest);

      await expect(generator.next()).rejects.toThrow(BadRequestException);
    });

    it('should validate diagram type', async () => {
      const invalidRequest = { ...validRequest, diagramType: 'invalid' as DiagramType };
      const generator = service.generateCanvas('user-123', invalidRequest);

      await expect(generator.next()).rejects.toThrow(BadRequestException);
    });

    it('should validate maxNodes range', async () => {
      const invalidRequest = { ...validRequest, maxNodes: 200 };
      const generator = service.generateCanvas('user-123', invalidRequest);

      await expect(generator.next()).rejects.toThrow(BadRequestException);
    });

    it('should apply layout after generation', async () => {
      const mockNodes = [
        { id: 'node-1', type: 'text', x: 0, y: 0, width: 200, height: 80, text: 'Node 1' },
        { id: 'node-2', type: 'text', x: 200, y: 100, width: 200, height: 80, text: 'Node 2' },
      ];

      // Mock generator that yields nodes then completes
      async function* mockGenerator() {
        yield {
          type: GenerateChunkType.NODE,
          data: { type: 'node', node: mockNodes[0] },
          timestamp: new Date(),
        };
        yield {
          type: GenerateChunkType.NODE,
          data: { type: 'node', node: mockNodes[1] },
          timestamp: new Date(),
        };
        yield {
          type: GenerateChunkType.COMPLETE,
          data: {
            type: 'complete',
            summary: 'Generated flowchart',
            totalNodes: 2,
            totalEdges: 0,
            tokensUsed: { inputTokens: 100, outputTokens: 200, totalTokens: 300 },
          },
          timestamp: new Date(),
        };
      }

      const layoutedNodes = mockNodes.map((n, i) => ({ ...n, x: i * 300, y: i * 150 }));
      mockClaudeProvider.generateCanvas.mockReturnValue(mockGenerator());
      mockLayoutService.applyLayoutForDiagramType.mockReturnValue({
        nodes: layoutedNodes,
        edges: [],
        metadata: { algorithm: 'dagre' },
      });

      const generator = service.generateCanvas('user-123', validRequest);
      const chunks: GenerateChunk[] = [];

      for await (const chunk of generator) {
        chunks.push(chunk);
      }

      // #1149: real-time NODE yield removed; only layout-adjusted batch is emitted
      expect(mockLayoutService.applyLayoutForDiagramType).toHaveBeenCalled();

      // Only layout-applied NODE chunks reach the client (no real-time pre-layout chunks)
      const nodeChunks = chunks.filter(c => c.type === GenerateChunkType.NODE);
      // 2 layout-updated only (original real-time yield removed in #1149)
      expect(nodeChunks).toHaveLength(2);

      // COMPLETE is the last chunk
      const lastChunk = chunks[chunks.length - 1];
      expect(lastChunk.type).toBe(GenerateChunkType.COMPLETE);

      // Layout-updated nodes carry the repositioned coordinates
      expect((nodeChunks[0].data as { node: { x: number } }).node.x).toBe(0);
      expect((nodeChunks[1].data as { node: { x: number } }).node.x).toBe(300);
    });

    it('should deduct credits after successful generation', async () => {
      async function* mockGenerator() {
        yield {
          type: GenerateChunkType.COMPLETE,
          data: {
            type: 'complete',
            summary: 'Generated flowchart',
            totalNodes: 0,
            totalEdges: 0,
            tokensUsed: { inputTokens: 100, outputTokens: 200, totalTokens: 300 },
          },
          timestamp: new Date(),
        };
      }

      mockClaudeProvider.generateCanvas.mockReturnValue(mockGenerator());

      const generator = service.generateCanvas('user-123', {
        ...validRequest,
        estimatedCredits: 5,
        applyLayout: false,
      });

      for await (const chunk of generator) {
        // consume generator
      }

      expect(mockCreditService.deductCredits).toHaveBeenCalledWith(
        'user-123',
        5,
        'AI generation',
        expect.objectContaining({ source: 'ai_generation' }),
      );
    });

    it('should yield error chunk on generation failure', async () => {
      async function* mockGenerator() {
        throw new Error('Provider error');
      }

      mockClaudeProvider.generateCanvas.mockReturnValue(mockGenerator());

      const generator = service.generateCanvas('user-123', validRequest);
      const chunks = [];

      for await (const chunk of generator) {
        chunks.push(chunk);
      }

      const errorChunk = chunks.find(c => c.type === GenerateChunkType.ERROR);
      expect(errorChunk).toBeDefined();
      if (errorChunk?.data && 'message' in errorChunk.data) {
        expect(errorChunk.data.message).toBe('Provider error');
      }
    });
  });

  describe('generateCanvasSync', () => {
    const validRequest: GenerateCanvasRequest = {
      prompt: 'Create a simple flowchart',
      diagramType: DiagramType.FLOWCHART,
      applyLayout: true,
    };

    it('should return complete result', async () => {
      const mockNode = {
        id: 'node-1',
        type: 'text',
        x: 0,
        y: 0,
        width: 200,
        height: 80,
        text: 'Node 1',
      };

      async function* mockGenerator() {
        yield {
          type: GenerateChunkType.NODE,
          data: { type: 'node', node: mockNode },
          timestamp: new Date(),
        };
        yield {
          type: GenerateChunkType.COMPLETE,
          data: {
            type: 'complete',
            summary: 'Generated flowchart',
            totalNodes: 1,
            totalEdges: 0,
            tokensUsed: { inputTokens: 100, outputTokens: 200, totalTokens: 300 },
          },
          timestamp: new Date(),
        };
      }

      mockClaudeProvider.generateCanvas.mockReturnValue(mockGenerator());
      // Layout mock must return valid result — streaming path (#1140) applies layout
      mockLayoutService.applyLayoutForDiagramType.mockReturnValue({
        nodes: [mockNode],
        edges: [],
        metadata: { algorithm: 'dagre' },
      });

      const result = await service.generateCanvasSync('user-123', validRequest);

      expect(result.nodes).toHaveLength(1);
      expect(result.summary).toBe('Generated flowchart');
      expect(result.metadata.inputTokens).toBe(100);
      expect(result.metadata.outputTokens).toBe(200);
    });

    it('should throw on error chunk', async () => {
      async function* mockGenerator() {
        yield {
          type: GenerateChunkType.ERROR,
          data: { type: 'error', message: 'Generation failed' },
          timestamp: new Date(),
        };
      }

      mockClaudeProvider.generateCanvas.mockReturnValue(mockGenerator());

      await expect(service.generateCanvasSync('user-123', validRequest)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('getDiagramTypes', () => {
    it('should return available diagram types', () => {
      const result = service.getDiagramTypes();

      expect(result).toContain(DiagramType.FLOWCHART);
      expect(result).toContain(DiagramType.MINDMAP);
    });
  });

  describe('getStyles', () => {
    it('should return available styles', () => {
      const result = service.getStyles();

      expect(result).toContain(DiagramStyle.PROFESSIONAL);
      expect(result).toContain(DiagramStyle.MINIMAL);
    });
  });

  describe('getLayoutAlgorithms', () => {
    it('should return available layout algorithms', () => {
      const result = service.getLayoutAlgorithms();

      expect(result).toContain('dagre');
      expect(result).toContain('force');
    });
  });

  // =========================================================================
  // BYOK Fallback Chain Tests — TEST-BYOK-001
  // =========================================================================

  describe('selectProvider (private)', () => {
    it('should return the first available provider (Claude priority)', () => {
      // Both available → returns Claude (first in map)
      mockClaudeProvider.isAvailable = true;
      mockOpenAIProvider.isAvailable = true;

      const provider = (service as any).selectProvider();
      expect(provider.name).toBe('claude');
    });

    it('should fall back to OpenAI when Claude is unavailable', () => {
      mockClaudeProvider.isAvailable = false;
      mockOpenAIProvider.isAvailable = true;

      const provider = (service as any).selectProvider();
      expect(provider.name).toBe('openai');
    });

    it('should fall back to Gemini when Claude and OpenAI are unavailable', () => {
      mockClaudeProvider.isAvailable = false;
      mockOpenAIProvider.isAvailable = false;
      mockGeminiProvider.isAvailable = true;

      const provider = (service as any).selectProvider();
      expect(provider.name).toBe('gemini');
    });

    it('should throw InternalServerErrorException when no providers available', () => {
      mockClaudeProvider.isAvailable = false;
      mockOpenAIProvider.isAvailable = false;
      mockGeminiProvider.isAvailable = false;

      expect(() => (service as any).selectProvider()).toThrow(InternalServerErrorException);
    });

    afterEach(() => {
      // Reset provider availability for other tests
      mockClaudeProvider.isAvailable = true;
      mockOpenAIProvider.isAvailable = false;
      mockGeminiProvider.isAvailable = false;
    });
  });

  describe('createDynamicProvider (private)', () => {
    it('should create a ClaudeProvider for anthropic', () => {
      const provider = (service as any).createDynamicProvider(
        'anthropic',
        'sk-ant-test',
        'claude-3-5-sonnet',
      );
      expect(provider).toBeDefined();
      expect(provider.constructor.name).toBe('ClaudeProvider');
    });

    it('should create an OpenAIProvider for openai', () => {
      const provider = (service as any).createDynamicProvider('openai', 'sk-openai-test');
      expect(provider).toBeDefined();
      expect(provider.constructor.name).toBe('OpenAIProvider');
    });

    it('should create a GeminiProvider for gemini', () => {
      const provider = (service as any).createDynamicProvider('gemini', 'AIza-test-key');
      expect(provider).toBeDefined();
      expect(provider.constructor.name).toBe('GeminiProvider');
    });

    it('should fall back to system provider for unknown provider name', () => {
      mockClaudeProvider.isAvailable = true;
      const provider = (service as any).createDynamicProvider('unknown', 'some-key');
      expect(provider.name).toBe('claude'); // system default
    });

    afterEach(() => {
      mockClaudeProvider.isAvailable = true;
    });
  });

  // ---------------------------------------------------------------------------
  // BYOK 폴백 체인 테스트 — TEST-BYOK-001
  // ---------------------------------------------------------------------------
  describe('BYOK fallback chain', () => {
    const byokRequest: GenerateCanvasRequest = {
      prompt: 'Create a flowchart',
      diagramType: DiagramType.FLOWCHART,
      byokApiKey: 'sk-ant-api03-byok-test-key',
      provider: 'anthropic',
    };

    function makeCompleteGenerator() {
      return (async function* () {
        yield {
          type: GenerateChunkType.COMPLETE,
          data: {
            type: 'complete',
            summary: 'done',
            totalNodes: 0,
            totalEdges: 0,
            tokensUsed: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
          },
          timestamp: new Date(),
        };
      })();
    }

    it('should use BYOK dynamic provider when byokApiKey and provider are set', async () => {
      const mockByokProvider = {
        name: 'claude',
        displayName: 'Claude (BYOK)',
        isAvailable: true,
        checkHealth: jest.fn().mockResolvedValue({ isHealthy: true }),
        estimateCredits: jest.fn().mockReturnValue({ credits: 0, confidence: 1 }),
        generateCanvas: jest.fn().mockReturnValue(makeCompleteGenerator()),
      };

      // Spy createDynamicProvider to return our mock BYOK provider
      jest.spyOn(service as any, 'createDynamicProvider').mockReturnValue(mockByokProvider);

      const chunks = [];
      for await (const chunk of service.generateCanvas('user-123', byokRequest)) {
        chunks.push(chunk);
      }

      // BYOK provider's generateCanvas was called
      expect(mockByokProvider.generateCanvas).toHaveBeenCalled();
      // System provider (claudeProvider) was NOT called
      expect(mockClaudeProvider.generateCanvas).not.toHaveBeenCalled();
    });

    it('should fall back to system provider when runGeneration throws for BYOK (e.g. setup failure)', async () => {
      // runGeneration only throws (without yielding) when setup code before its
      // internal try/catch throws — e.g. buildGenerateOptionsWithExisting raises.
      // We spy on runGeneration to simulate this setup-phase error.
      const runGenerationSpy = jest.spyOn(service as any, 'runGeneration');
      runGenerationSpy
        .mockImplementationOnce(async function* () {
          // Simulate a setup error that escapes runGeneration (thrown before internal try/catch)
          throw new Error('BYOK setup failed: canvas not found');
        })
        .mockImplementationOnce(async function* () {
          // System provider fallback succeeds
          yield {
            type: GenerateChunkType.COMPLETE,
            data: {
              type: 'complete',
              summary: 'fallback done',
              totalNodes: 0,
              totalEdges: 0,
              tokensUsed: { inputTokens: 5, outputTokens: 10, totalTokens: 15 },
            },
            timestamp: new Date(),
          };
        });

      jest
        .spyOn(service as any, 'createDynamicProvider')
        .mockReturnValue({ name: 'claude', isAvailable: true, generateCanvas: jest.fn() });

      const chunks = [];
      for await (const chunk of service.generateCanvas('user-123', byokRequest)) {
        chunks.push(chunk);
      }

      // runGeneration called twice: once for BYOK (threw), once for system fallback
      expect(runGenerationSpy).toHaveBeenCalledTimes(2);
      expect(chunks.some(c => c.type === GenerateChunkType.COMPLETE)).toBe(true);
    });

    it('should yield ERROR chunk (not fallback) when BYOK streaming fails mid-generation', async () => {
      // runGeneration catches streaming errors internally → yields ERROR chunk.
      // The system provider is NOT invoked in this case.
      const mockByokProvider = {
        name: 'claude',
        displayName: 'Claude (BYOK)',
        isAvailable: true,
        checkHealth: jest.fn(),
        estimateCredits: jest.fn(),
        generateCanvas: jest.fn().mockImplementation(async function* () {
          throw new Error('rate limit exceeded');
        }),
      };

      jest.spyOn(service as any, 'createDynamicProvider').mockReturnValue(mockByokProvider);

      const chunks = [];
      for await (const chunk of service.generateCanvas('user-123', byokRequest)) {
        chunks.push(chunk);
      }

      // ERROR chunk is yielded by runGeneration's catch
      expect(chunks.some(c => c.type === GenerateChunkType.ERROR)).toBe(true);
      // System provider was NOT called (no fallback for streaming errors)
      expect(mockClaudeProvider.generateCanvas).not.toHaveBeenCalled();
    });

    it('should use system provider directly when no byokApiKey is provided', async () => {
      const systemRequest: GenerateCanvasRequest = {
        prompt: 'Create a mindmap',
        diagramType: DiagramType.MINDMAP,
      };

      mockClaudeProvider.generateCanvas.mockReturnValue(makeCompleteGenerator());

      const createDynamicSpy = jest.spyOn(service as any, 'createDynamicProvider');

      const chunks = [];
      for await (const chunk of service.generateCanvas('user-123', systemRequest)) {
        chunks.push(chunk);
      }

      // createDynamicProvider must NOT be called when no BYOK key
      expect(createDynamicSpy).not.toHaveBeenCalled();
      expect(mockClaudeProvider.generateCanvas).toHaveBeenCalled();
    });

    it('should not deduct credits when BYOK key is present', async () => {
      const mockByokProvider = {
        name: 'claude',
        displayName: 'Claude (BYOK)',
        isAvailable: true,
        checkHealth: jest.fn(),
        estimateCredits: jest.fn(),
        generateCanvas: jest.fn().mockReturnValue(makeCompleteGenerator()),
      };

      jest.spyOn(service as any, 'createDynamicProvider').mockReturnValue(mockByokProvider);

      const chunks = [];
      for await (const chunk of service.generateCanvas('user-123', {
        ...byokRequest,
        estimatedCredits: 10,
      })) {
        chunks.push(chunk);
      }

      // Credits must NOT be deducted for BYOK requests
      expect(mockCreditService.deductCredits).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// #1131 — Provider priority based on OPENAI_BASE_URL (#1131)
// ---------------------------------------------------------------------------

describe('AiService — provider priority (#1131)', () => {
  /** Builds a minimal AiService with controlled ConfigService */
  async function buildService(
    configOverrides: Record<string, string | undefined>,
  ): Promise<AiService> {
    const config = {
      get: jest.fn(
        (key: string, defaultVal?): unknown => configOverrides[key] ?? defaultVal ?? null,
      ),
    };

    const claude = {
      name: 'claude',
      displayName: 'Claude',
      isAvailable: true,
      checkHealth: jest.fn().mockResolvedValue({ isHealthy: true, lastChecked: new Date() }),
      estimateCredits: jest
        .fn()
        .mockReturnValue({ credits: 5, breakdown: {}, isApproximate: true }),
      generateCanvas: jest.fn(),
    };
    const openai = {
      name: 'openai',
      displayName: 'OpenAI',
      isAvailable: true,
      checkHealth: jest.fn().mockResolvedValue({ isHealthy: true, lastChecked: new Date() }),
      estimateCredits: jest
        .fn()
        .mockReturnValue({ credits: 5, breakdown: {}, isApproximate: true }),
      generateCanvas: jest.fn(),
    };

    const mockRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        update: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            setParameter: jest.fn().mockReturnValue({
              where: jest
                .fn()
                .mockReturnValue({ execute: jest.fn().mockResolvedValue({ affected: 1 }) }),
            }),
          }),
        }),
      }),
    };
    const mockRedis = {
      getClient: jest.fn().mockReturnValue({
        pipeline: jest.fn().mockReturnValue({
          incr: jest.fn().mockReturnThis(),
          ttl: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            [null, 1],
            [null, -1],
          ]),
        }),
        expire: jest.fn(),
        decr: jest.fn(),
        get: jest.fn().mockResolvedValue(null),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: getRepositoryToken(User), useValue: mockRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockRepo },
        {
          provide: getRepositoryToken(Subscription),
          useValue: { findOne: jest.fn().mockResolvedValue(null) },
        },
        { provide: ClaudeProvider, useValue: claude },
        { provide: OpenAIProvider, useValue: openai },
        {
          provide: GeminiProvider,
          useValue: {
            name: 'gemini',
            displayName: 'Gemini',
            isAvailable: false,
            checkHealth: jest.fn().mockResolvedValue({ isHealthy: false, lastChecked: new Date() }),
            estimateCredits: jest.fn(),
            generateCanvas: jest.fn(),
          },
        },
        {
          provide: LayoutService,
          useValue: {
            applyLayoutForDiagramType: jest.fn(),
            getAvailableAlgorithms: jest.fn().mockReturnValue([]),
          },
        },
        {
          provide: PromptService,
          useValue: {
            getDiagramTypes: jest.fn().mockReturnValue([]),
            getStyles: jest.fn().mockReturnValue([]),
            getLanguages: jest.fn().mockReturnValue([]),
          },
        },
        {
          provide: CreditService,
          useValue: { deductCredits: jest.fn(), getMonthlyUsage: jest.fn().mockResolvedValue(0) },
        },
        { provide: ConfigService, useValue: config },
        { provide: RedisConfigService, useValue: mockRedis },
        {
          provide: AiCostCalculator,
          useValue: { calculateCredits: jest.fn().mockReturnValue(10) },
        },
      ],
    }).compile();

    return module.get<AiService>(AiService);
  }

  it('should register claude first when OPENAI_BASE_URL is not set', async () => {
    const svc = await buildService({});
    const statuses = await svc.getProviderStatus();
    expect(statuses[0].name).toBe('claude');
    expect(statuses[1].name).toBe('openai');
  });

  it('should register openai first when OPENAI_BASE_URL is set', async () => {
    const svc = await buildService({ OPENAI_BASE_URL: 'http://127.0.0.1:10531/v1' });
    const statuses = await svc.getProviderStatus();
    expect(statuses[0].name).toBe('openai');
    expect(statuses[1].name).toBe('claude');
  });

  it('selectProvider should pick openai when proxy URL is set and openai is available', async () => {
    const svc = await buildService({ OPENAI_BASE_URL: 'http://127.0.0.1:10531/v1' });
    // selectProvider is private — inspect via getProviderStatus order + isAvailable
    const statuses = await svc.getProviderStatus();
    const firstAvailable = statuses.find(s => s.isAvailable);
    expect(firstAvailable?.name).toBe('openai');
  });

  it('selectProvider should pick claude when proxy URL is not set', async () => {
    const svc = await buildService({});
    const statuses = await svc.getProviderStatus();
    const firstAvailable = statuses.find(s => s.isAvailable);
    expect(firstAvailable?.name).toBe('claude');
  });
});

// ---------------------------------------------------------------------------
// #1140 — Layout applied in streaming generateCanvas path
// ---------------------------------------------------------------------------

describe('AiService — streaming layout (#1140)', () => {
  let service: AiService;
  let mockLayout: { applyLayoutForDiagramType: jest.Mock };

  const mockNode = (id: string) => ({
    id,
    type: 'text' as const,
    x: 0,
    y: 0,
    width: 200,
    height: 80,
    text: id,
  });

  async function* makeProviderGen(nodeIds: string[], detectedType?: string) {
    for (const id of nodeIds) {
      yield {
        type: GenerateChunkType.NODE,
        data: { type: 'node', node: mockNode(id) },
        timestamp: new Date(),
      };
    }
    yield {
      type: GenerateChunkType.COMPLETE,
      data: {
        type: 'complete',
        summary: 'done',
        totalNodes: nodeIds.length,
        totalEdges: 0,
        tokensUsed: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
        detectedType,
      },
      timestamp: new Date(),
    };
  }

  beforeEach(async () => {
    mockLayout = { applyLayoutForDiagramType: jest.fn() };

    const mockRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        update: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            setParameter: jest.fn().mockReturnValue({
              where: jest
                .fn()
                .mockReturnValue({ execute: jest.fn().mockResolvedValue({ affected: 1 }) }),
            }),
          }),
        }),
      }),
    };
    const mockRedis = {
      getClient: jest.fn().mockReturnValue({
        pipeline: jest.fn().mockReturnValue({
          incr: jest.fn().mockReturnThis(),
          ttl: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            [null, 1],
            [null, -1],
          ]),
        }),
        expire: jest.fn(),
        decr: jest.fn(),
        get: jest.fn().mockResolvedValue(null),
      }),
    };
    const mockClaude = {
      name: 'claude',
      displayName: 'Claude',
      isAvailable: true,
      checkHealth: jest.fn().mockResolvedValue({ isHealthy: true, lastChecked: new Date() }),
      estimateCredits: jest
        .fn()
        .mockReturnValue({ credits: 5, breakdown: {}, isApproximate: true }),
      generateCanvas: jest.fn(),
    };
    const mockOpenAI = {
      name: 'openai',
      displayName: 'OpenAI',
      isAvailable: false,
      checkHealth: jest.fn().mockResolvedValue({ isHealthy: false, lastChecked: new Date() }),
      estimateCredits: jest.fn(),
      generateCanvas: jest.fn(),
    };
    const config = {
      get: jest.fn((key: string, defaultVal?): unknown => defaultVal ?? null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: getRepositoryToken(User), useValue: mockRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockRepo },
        {
          provide: getRepositoryToken(Subscription),
          useValue: { findOne: jest.fn().mockResolvedValue(null) },
        },
        { provide: ClaudeProvider, useValue: mockClaude },
        { provide: OpenAIProvider, useValue: mockOpenAI },
        {
          provide: GeminiProvider,
          useValue: {
            name: 'gemini',
            displayName: 'Gemini',
            isAvailable: false,
            checkHealth: jest.fn().mockResolvedValue({ isHealthy: false, lastChecked: new Date() }),
            estimateCredits: jest.fn(),
            generateCanvas: jest.fn(),
          },
        },
        { provide: LayoutService, useValue: mockLayout },
        {
          provide: PromptService,
          useValue: {
            getDiagramTypes: jest.fn().mockReturnValue(Object.values(DiagramType)),
            getStyles: jest.fn().mockReturnValue([]),
            getLanguages: jest.fn().mockReturnValue([]),
          },
        },
        {
          provide: CreditService,
          useValue: { deductCredits: jest.fn(), getMonthlyUsage: jest.fn().mockResolvedValue(0) },
        },
        { provide: ConfigService, useValue: config },
        { provide: RedisConfigService, useValue: mockRedis },
        {
          provide: AiCostCalculator,
          useValue: { calculateCredits: jest.fn().mockReturnValue(10) },
        },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
    // Wire the claude provider's generateCanvas mock
    (
      module.get(ClaudeProvider) as jest.Mocked<typeof mockClaude>
    ).generateCanvas.mockImplementation(() => makeProviderGen(['n1', 'n2']));

    // Default layout result
    mockLayout.applyLayoutForDiagramType.mockReturnValue({
      nodes: [
        { ...mockNode('n1'), x: 100 },
        { ...mockNode('n2'), x: 200 },
      ],
      edges: [],
      metadata: { algorithm: 'dagre' },
    });
  });

  it('should call applyLayoutForDiagramType in streaming path', async () => {
    const chunks: GenerateChunk[] = [];
    for await (const chunk of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.FLOWCHART,
      applyLayout: true,
    })) {
      chunks.push(chunk);
    }

    expect(mockLayout.applyLayoutForDiagramType).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'n1' })]),
      expect.any(Array),
      DiagramType.FLOWCHART,
    );
  });

  it('should emit layout-updated NODE chunks before COMPLETE (#1149)', async () => {
    const chunks: GenerateChunk[] = [];
    for await (const chunk of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.FLOWCHART,
    })) {
      chunks.push(chunk);
    }

    const nodeChunks = chunks.filter(c => c.type === GenerateChunkType.NODE);
    // #1149: real-time NODE yield removed — only 2 layout-updated chunks reach client
    expect(nodeChunks).toHaveLength(2);

    // Layout-updated nodes carry repositioned coords
    expect((nodeChunks[0].data as { node: { x: number } }).node.x).toBe(100);
    expect((nodeChunks[1].data as { node: { x: number } }).node.x).toBe(200);

    // COMPLETE must be the final chunk
    expect(chunks[chunks.length - 1].type).toBe(GenerateChunkType.COMPLETE);
  });

  it('should skip layout when applyLayout is false', async () => {
    const chunks: GenerateChunk[] = [];
    for await (const chunk of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.FLOWCHART,
      applyLayout: false,
    })) {
      chunks.push(chunk);
    }

    expect(mockLayout.applyLayoutForDiagramType).not.toHaveBeenCalled();
    // #1149: real-time yield removed; applyLayout=false → no NODE chunks at all (only COMPLETE)
    expect(chunks.filter(c => c.type === GenerateChunkType.NODE)).toHaveLength(0);
  });

  it('should use FLOWCHART fallback for AUTO diagramType with no detectedType', async () => {
    // Provider yields COMPLETE without detectedType
    (service as unknown as { providers: Map<string, { generateCanvas: jest.Mock }> }).providers
      .get('claude')!
      .generateCanvas.mockImplementation(() => makeProviderGen(['n1'], undefined));

    for await (const _ of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.AUTO,
    })) {
      /* consume */
    }

    expect(mockLayout.applyLayoutForDiagramType).toHaveBeenCalledWith(
      expect.any(Array),
      expect.any(Array),
      DiagramType.FLOWCHART, // fallback
    );
  });

  it('should use detectedType from COMPLETE for AUTO diagramType', async () => {
    (service as unknown as { providers: Map<string, { generateCanvas: jest.Mock }> }).providers
      .get('claude')!
      .generateCanvas.mockImplementation(() => makeProviderGen(['n1'], 'mindmap'));

    for await (const _ of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.AUTO,
    })) {
      /* consume */
    }

    expect(mockLayout.applyLayoutForDiagramType).toHaveBeenCalledWith(
      expect.any(Array),
      expect.any(Array),
      'mindmap',
    );
  });

  /**
   * #1149 — SSE schema consistency regression guard.
   *
   * Verifies that every NODE chunk yielded by the streaming path has the exact
   * shape expected by GenerationTaskService.runGenerationLoop() and, by
   * extension, by the FE SSE schema { type: 'node', seq?, node: { id } }.
   *
   * Chunk shape expected:  { type: NODE, data: { type: 'node', node: CanvasNode } }
   *   → GenerationTaskService extracts data.node → emits { type: 'node', seq, node }
   *   → FE sseEventSchema parses successfully
   */
  it('NODE chunks yielded by streaming path have SSE-compatible shape (#1149)', async () => {
    const chunks: GenerateChunk[] = [];
    for await (const chunk of service.generateCanvas('u1', {
      prompt: 'test',
      diagramType: DiagramType.FLOWCHART,
    })) {
      chunks.push(chunk);
    }

    const nodeChunks = chunks.filter(c => c.type === GenerateChunkType.NODE);
    expect(nodeChunks.length).toBeGreaterThan(0);

    for (const chunk of nodeChunks) {
      // Must have data field
      expect(chunk.data).toBeDefined();
      // data must be object with type discriminator and node
      const data = chunk.data as { type?: unknown; node?: unknown };
      expect(data.type).toBe('node'); // matches NodeChunkData.type
      expect(data.node).toBeDefined(); // GenerationTaskService extracts this
      // The extracted node must have an id (required by FE looseNodeSchema)
      const node = data.node as { id?: unknown };
      expect(typeof node.id).toBe('string');
    }
  });
});
