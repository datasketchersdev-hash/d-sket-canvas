/**
 * StructuringService Unit Tests — MEETING-STRUCT-001
 *
 * StructuringService는 StructuringProvider에 위임하는 thin coordinator.
 * LLM 동작은 AnthropicStructuringProvider 통해 테스트:
 * - structurize: 정상 / BYOK(Anthropic) / BYOK(OpenAI) / client 미설정 / API 에러
 * - parseResult: 정상 JSON / 마크다운 펜스 / 파싱 실패
 *
 * (#1087 Phase 0: AnthropicStructuringProvider를 test module에 제공)
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { StructuringService } from '../structuring/structuring.service';
import { AnthropicStructuringProvider } from '../structuring/anthropic-structuring.provider';
import { STRUCTURING_PROVIDER } from '../structuring/structuring-provider.interface';

// Mock the Anthropic SDK at module level
const mockAnthropicCreate = jest.fn();
jest.mock('@anthropic-ai/sdk', () => {
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
      messages: { create: mockAnthropicCreate },
    })),
  };
});

// Mock the OpenAI SDK at module level
const mockOpenAICreate = jest.fn();
jest.mock('openai', () => {
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
      chat: { completions: { create: mockOpenAICreate } },
    })),
  };
});

describe('StructuringService', () => {
  let service: StructuringService;

  // Alias for backward-compat in tests that use `mockCreate`
  const mockCreate = mockAnthropicCreate;

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: string): string | undefined => {
      if (key === 'ANTHROPIC_API_KEY') return 'test-api-key';
      if (key === 'OPENAI_API_KEY') return undefined;
      if (key === 'MEETING_STRUCTURING_MODEL') return defaultValue ?? 'claude-haiku-4-5-20251001';
      if (key === 'MEETING_STRUCTURING_OPENAI_MODEL') return defaultValue ?? 'gpt-4o-mini';
      return defaultValue;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockAnthropicCreate.mockReset();
    mockOpenAICreate.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StructuringService,
        AnthropicStructuringProvider,
        { provide: STRUCTURING_PROVIDER, useClass: AnthropicStructuringProvider },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<StructuringService>(StructuringService);
  });

  // ==========================================================================
  // structurize — normal flow
  // ==========================================================================

  describe('structurize', () => {
    const validResponse = {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            reasoning: 'Sequential login flow — flowchart',
            additions: [
              { id: 'node-1', type: 'node', data: { label: '로그인', type: 'default' } },
              { id: 'edge-1', type: 'edge', data: { source: 'node-1', target: 'node-2' } },
            ],
            modifications: [],
            removals: [],
            detectedStrategy: 'flowchart',
          }),
        },
      ],
    };

    it('should return structured result from Claude API', async () => {
      mockCreate.mockResolvedValue(validResponse);

      const result = await service.structurize('사용자가 로그인하면 대시보드로 이동합니다', [], []);

      expect(result.additions).toHaveLength(2);
      expect(result.detectedStrategy).toBe('flowchart');
      expect(result.modifications).toEqual([]);
      expect(result.removals).toEqual([]);
    });

    it('keeps the explicit meeting language in the V1 prompt without forwarding graph context', async () => {
      mockCreate.mockResolvedValue(validResponse);
      const config = new ConfigService({ STRUCTURING_V2_ENABLED: 'false', ANTHROPIC_API_KEY: 'test-api-key' });
      const v1Service = new StructuringService(new AnthropicStructuringProvider(config), config);

      await v1Service.structurize('example transcript', [], [], undefined, undefined, true, {
        sessionId: 'session-1', runIndex: 0, compressedTree: 'v2 canvas tree', reasoningHistory: [],
        previousStrategy: null, totalNodeCount: 0, totalEdgeCount: 0, language: 'ko',
      }, 'en');

      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        system: expect.stringContaining('written in English, the language selected for this meeting'),
        messages: [{ role: 'user', content: expect.stringContaining('[Current Canvas State]') }],
      }));
      expect(mockCreate.mock.calls[0]?.[0].messages[0].content).not.toContain('v2 canvas tree');
    });

    it('should pass existing nodes and edges to the prompt', async () => {
      mockCreate.mockResolvedValue(validResponse);

      const existingNodes = [{ id: 'n1', type: 'text', label: 'Existing' }];
      const existingEdges = [{ source: 'n1', target: 'n2' }];

      await service.structurize('new text', existingNodes, existingEdges);

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [{ role: 'user', content: expect.stringContaining('Existing') }],
        }),
      );
    });

    it('should include speaker color in prompt when provided', async () => {
      mockCreate.mockResolvedValue(validResponse);

      await service.structurize('text', [], [], '#FF5733');

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [{ role: 'user', content: expect.stringContaining('#FF5733') }],
        }),
      );
    });

    it('should use BYOK Anthropic key when provided', async () => {
      mockAnthropicCreate.mockResolvedValue(validResponse);
      const Anthropic = require('@anthropic-ai/sdk').default;

      await service.structurize('text', [], [], undefined, {
        apiKey: 'byok-key-123',
        provider: 'anthropic',
      });

      // A new Anthropic client should be created with the BYOK key + 30s timeout
      expect(Anthropic).toHaveBeenCalledWith({ apiKey: 'byok-key-123', timeout: 30_000 });
      expect(mockAnthropicCreate).toHaveBeenCalled();
    });

    it('should use BYOK OpenAI key when provider is openai', async () => {
      const openaiResponse = {
        choices: [
          {
            message: {
              content: JSON.stringify({
                reasoning: 'OpenAI path',
                additions: [
                  { id: 'node-1', type: 'node', data: { label: '로그인', type: 'default' } },
                ],
                modifications: [],
                removals: [],
                detectedStrategy: 'flowchart',
              }),
            },
          },
        ],
      };
      mockOpenAICreate.mockResolvedValue(openaiResponse);
      const OpenAI = require('openai').default;

      const result = await service.structurize('text', [], [], undefined, {
        apiKey: 'openai-key-abc',
        provider: 'openai',
      });

      expect(OpenAI).toHaveBeenCalledWith({ apiKey: 'openai-key-abc', timeout: 30_000 });
      expect(mockOpenAICreate).toHaveBeenCalledWith(
        expect.objectContaining({ response_format: { type: 'json_object' } }),
      );
      expect(result.additions).toHaveLength(1);
      expect(result.detectedStrategy).toBe('flowchart');
    });

    it('propagates API failures for retry', async () => {
      mockCreate.mockRejectedValue(new Error('API rate limit'));

      await expect(service.structurize('text', [], [])).rejects.toThrow('API rate limit');
    });

    it('reports missing model configuration', async () => {
      // Create service without any AI API keys
      const noKeyConfig = {
        get: jest.fn((key: string, defaultValue?: string): string | undefined => {
          if (key === 'ANTHROPIC_API_KEY') return undefined;
          if (key === 'OPENAI_API_KEY') return undefined;
          return defaultValue;
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          StructuringService,
          AnthropicStructuringProvider,
          { provide: STRUCTURING_PROVIDER, useClass: AnthropicStructuringProvider },
          { provide: ConfigService, useValue: noKeyConfig },
        ],
      }).compile();

      const noKeyService = module.get<StructuringService>(StructuringService);
      await expect(noKeyService.structurize('text', [], [])).rejects.toThrow('No meeting structuring model is configured');
    });
  });

  // ==========================================================================
  // parseResult (private — tested via structurize output)
  // ==========================================================================

  describe('parseResult (via structurize)', () => {
    it('should handle JSON wrapped in markdown code fences', async () => {
      mockCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '```json\n{"additions":[],"modifications":[{"id":"n1","updates":{"label":"Updated"}}],"removals":["n2"],"detectedStrategy":"mindmap"}\n```',
          },
        ],
      });

      const result = await service.structurize('text', [], []);
      expect(result.modifications).toHaveLength(1);
      expect(result.removals).toEqual(['n2']);
      expect(result.detectedStrategy).toBe('mindmap');
    });

    it('should default to hybrid for unknown strategy values', async () => {
      mockCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '{"additions":[],"modifications":[],"removals":[],"detectedStrategy":"unknown_type"}',
          },
        ],
      });

      const result = await service.structurize('text', [], []);
      expect(result.detectedStrategy).toBe('hybrid');
    });

    it('reports a non-JSON response as a model failure', async () => {
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: 'Sorry, I cannot process that.' }],
      });

      await expect(service.structurize('text', [], [])).rejects.toThrow('did not return a JSON object');
    });

    it('reports an empty response as a model failure', async () => {
      mockCreate.mockResolvedValue({
        content: [{ type: 'image', source: {} }],
      });

      await expect(service.structurize('text', [], [])).rejects.toThrow('returned an empty response');
    });

    it('should handle partial JSON with missing fields gracefully', async () => {
      mockCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '{"additions":[{"id":"n1","type":"node","data":{"label":"Test"}}],"detectedStrategy":"flowchart"}',
          },
        ],
      });

      const result = await service.structurize('text', [], []);
      expect(result.additions).toHaveLength(1);
      expect(result.modifications).toEqual([]);
      expect(result.removals).toEqual([]);
    });
  });

  // ==========================================================================
  // service name
  // ==========================================================================

  describe('metadata', () => {
    it('should have name "claude-structuring"', () => {
      expect(service.name).toBe('claude-structuring');
    });
  });
});
