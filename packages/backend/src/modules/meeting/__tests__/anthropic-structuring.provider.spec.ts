/**
 * AnthropicStructuringProvider Unit Tests — MEETING-STRUCT-002
 *
 * (#1087 Phase 0) Provider-level tests focused on:
 * - estimateCredits / getModelName metadata
 * - structurize: normal Anthropic path / BYOK Anthropic / BYOK OpenAI / no-key / API error
 * - mindmapMode compatibility: delegates to decision-tree system prompt
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AnthropicStructuringProvider } from '../structuring/anthropic-structuring.provider';
import { MEETING_CREDIT_CONFIG } from '../meeting-credit.config';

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

describe('AnthropicStructuringProvider', () => {
  let provider: AnthropicStructuringProvider;

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: string): string | undefined => {
      if (key === 'ANTHROPIC_API_KEY') return 'test-anthropic-key';
      if (key === 'OPENAI_API_KEY') return undefined;
      if (key === 'MEETING_STRUCTURING_MODEL') return defaultValue ?? 'claude-haiku-4-5-20251001';
      if (key === 'MEETING_STRUCTURING_OPENAI_MODEL') return defaultValue ?? 'gpt-4o-mini';
      return defaultValue;
    }),
  };

  const validAnthropicResponse = {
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

  beforeEach(async () => {
    jest.clearAllMocks();
    mockAnthropicCreate.mockReset();
    mockOpenAICreate.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnthropicStructuringProvider,
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    provider = module.get<AnthropicStructuringProvider>(AnthropicStructuringProvider);
  });

  // ==========================================================================
  // Metadata
  // ==========================================================================

  describe('estimateCredits', () => {
    it('should return MEETING_CREDIT_CONFIG.structuringPerCall', () => {
      expect(provider.estimateCredits()).toBe(MEETING_CREDIT_CONFIG.structuringPerCall);
    });
  });

  describe('getModelName', () => {
    it('should return the configured model id', () => {
      expect(provider.getModelName()).toBe('claude-haiku-4-5-20251001');
    });
  });

  // ==========================================================================
  // structurize — normal Anthropic path
  // ==========================================================================

  describe('structurize', () => {
    it('should return structured result from Claude API', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      const result = await provider.structurize(
        '사용자가 로그인하면 대시보드로 이동합니다',
        [],
        [],
      );

      expect(result.additions).toHaveLength(2);
      expect(result.detectedStrategy).toBe('flowchart');
      expect(result.modifications).toEqual([]);
      expect(result.removals).toEqual([]);
    });

    it('should include speaker color in user prompt when provided', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      await provider.structurize('text', [], [], '#FF5733');

      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [{ role: 'user', content: expect.stringContaining('#FF5733') }],
        }),
      );
    });

    it('reports unavailable configuration so a transcript batch can be retried', async () => {
      const noKeyConfig = {
        get: jest.fn((key: string, defaultValue?: string): string | undefined => {
          if (key === 'ANTHROPIC_API_KEY') return undefined;
          if (key === 'OPENAI_API_KEY') return undefined;
          return defaultValue;
        }),
      };

      const module = await Test.createTestingModule({
        providers: [
          AnthropicStructuringProvider,
          { provide: ConfigService, useValue: noKeyConfig },
        ],
      }).compile();

      const noKeyProvider = module.get<AnthropicStructuringProvider>(AnthropicStructuringProvider);
      await expect(noKeyProvider.structurize('text', [], []))
        .rejects.toThrow('No meeting structuring model is configured');
    });

    it('reports transport errors to the structuring pipeline', async () => {
      mockAnthropicCreate.mockRejectedValue(new Error('API rate limit'));

      await expect(provider.structurize('text', [], [])).rejects.toThrow('API rate limit');
    });

    it('should use BYOK Anthropic key when provided', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);
      const Anthropic = require('@anthropic-ai/sdk').default;

      await provider.structurize('text', [], [], undefined, {
        apiKey: 'byok-key-123',
        provider: 'anthropic',
      });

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
                  { id: 'node-1', type: 'node', data: { label: 'Test', type: 'default' } },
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

      const result = await provider.structurize('text', [], [], undefined, {
        apiKey: 'openai-key',
        provider: 'openai',
      });

      expect(OpenAI).toHaveBeenCalledWith({ apiKey: 'openai-key', timeout: 30_000 });
      expect(mockOpenAICreate).toHaveBeenCalledWith(
        expect.objectContaining({ response_format: { type: 'json_object' } }),
      );
      expect(result.additions).toHaveLength(1);
    });

    it.each([
      ['http://host.docker.internal:18000/v1', '', 'local-meeting-structuring'],
      ['https://meeting-inference.example.test/v1', 'meeting-key', 'meeting-key'],
    ])('prefers the dedicated meeting model at %s without changing summary routing', async (baseURL, dedicatedKey, expectedKey) => {
      const OpenAI = require('openai').default;
      const dedicated = new AnthropicStructuringProvider(new ConfigService({
        ANTHROPIC_API_KEY: 'test-anthropic-key',
        OPENAI_API_KEY: 'test-openai-key',
        MEETING_STRUCTURING_OPENAI_BASE_URL: baseURL,
        MEETING_STRUCTURING_OPENAI_API_KEY: dedicatedKey,
        MEETING_STRUCTURING_LOCAL_MODEL: 'qwen3-8b',
      }));
      mockOpenAICreate.mockResolvedValue({
        choices: [{ message: { content: validAnthropicResponse.content[0]?.text } }],
      });

      const result = await dedicated.structurize('의견을 모으고 결정합니다.', [], []);
      expect(result.detectedStrategy).toBe('flowchart');
      expect(OpenAI).toHaveBeenLastCalledWith({
        apiKey: expectedKey,
        baseURL,
        timeout: 30_000,
      });
      expect(mockOpenAICreate).toHaveBeenCalledWith(expect.objectContaining({
        model: 'qwen3-8b',
        response_format: { type: 'json_object' },
      }));
      expect(mockAnthropicCreate).not.toHaveBeenCalled();

      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);
      await dedicated.generateText('System instructions', 'Meeting summary input');
      expect(mockAnthropicCreate).toHaveBeenCalledTimes(1);
      expect(mockOpenAICreate).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['120000', 120_000],
      [undefined, 30_000],
      ['0', 30_000],
      ['45000.5', 30_000],
      ['300001', 30_000],
      ['slow', 30_000],
    ])('uses the dedicated OpenAI timeout %s as %i ms', (setting, timeout) => {
      const OpenAI = require('openai').default;
      new AnthropicStructuringProvider(new ConfigService({
        MEETING_STRUCTURING_OPENAI_BASE_URL: 'http://canvas-model-relay:18081/v1',
        MEETING_STRUCTURING_OPENAI_API_KEY: 'meeting-key',
        MEETING_STRUCTURING_LOCAL_MODEL: 'canvas-diagram-qwen3-8b',
        MEETING_STRUCTURING_OPENAI_TIMEOUT_MS: setting,
      }));
      expect(OpenAI).toHaveBeenLastCalledWith(expect.objectContaining({
        baseURL: 'http://canvas-model-relay:18081/v1',
        timeout,
      }));
    });

    it('uses the dedicated meeting model for text generation if no general provider is configured', async () => {
      const dedicated = new AnthropicStructuringProvider(new ConfigService({
        MEETING_STRUCTURING_OPENAI_BASE_URL: 'http://canvas-model-relay:18081/v1',
        MEETING_STRUCTURING_OPENAI_API_KEY: 'meeting-key',
        MEETING_STRUCTURING_LOCAL_MODEL: 'canvas-diagram-qwen3-8b',
      }));
      const summary = '{"decisions":[],"nextActions":[],"openIssues":[]}';
      mockOpenAICreate.mockResolvedValue({ choices: [{ message: { content: summary } }] });

      await expect(dedicated.generateText('System instructions', 'Meeting summary input')).resolves.toBe(summary);
      expect(mockOpenAICreate).toHaveBeenCalledWith(expect.objectContaining({
        model: 'canvas-diagram-qwen3-8b',
        response_format: { type: 'json_object' },
      }));
      expect(mockAnthropicCreate).not.toHaveBeenCalled();
    });

    it('keeps OpenAI BYOK credentials and model on the official endpoint', async () => {
      const OpenAI = require('openai').default;
      const dedicated = new AnthropicStructuringProvider(new ConfigService({
        MEETING_STRUCTURING_OPENAI_BASE_URL: 'http://localhost:18000/v1',
        MEETING_STRUCTURING_LOCAL_MODEL: 'qwen3-8b',
        MEETING_STRUCTURING_OPENAI_MODEL: 'gpt-4o-mini',
      }));
      mockOpenAICreate.mockResolvedValue({
        choices: [{ message: { content: validAnthropicResponse.content[0]?.text } }],
      });

      await dedicated.structurize('회의 안건', [], [], undefined, {
        apiKey: 'byok-key',
        provider: 'openai',
      });
      expect(OpenAI).toHaveBeenLastCalledWith({
        apiKey: 'byok-key',
        baseURL: 'https://api.openai.com/v1',
        timeout: 30_000,
      });
      expect(mockOpenAICreate).toHaveBeenCalledWith(expect.objectContaining({
        model: 'gpt-4o-mini',
      }));
    });

    it('does not reuse system credentials or fall back to cloud for an unauthorized meeting endpoint', async () => {
      const baseURL = 'https://meeting-inference.example.test/v1';
      const OpenAI = require('openai').default;
      const dedicated = new AnthropicStructuringProvider(new ConfigService({
        ANTHROPIC_API_KEY: 'test-anthropic-key',
        OPENAI_API_KEY: 'test-openai-key',
        MEETING_STRUCTURING_OPENAI_BASE_URL: baseURL,
        MEETING_STRUCTURING_LOCAL_MODEL: 'qwen3-8b',
      }));

      await expect(dedicated.structurize('회의 안건', [], []))
        .rejects.toThrow('No meeting structuring model is configured');
      expect(OpenAI).not.toHaveBeenCalledWith(expect.objectContaining({ baseURL }));
      expect(mockOpenAICreate).not.toHaveBeenCalled();
      expect(mockAnthropicCreate).not.toHaveBeenCalled();
    });

    it.each(['decision-tree', 'hybrid', undefined])('keeps the requested decision tree when the model reports %s', async (modelStrategy) => {
      mockAnthropicCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              reasoning: 'Decision tree path',
              additions: [],
              modifications: [],
              removals: [],
              detectedStrategy: modelStrategy,
            }),
          },
        ],
      });

      const result = await provider.structurize('text', [], [], undefined, undefined, true);
      expect(result.detectedStrategy).toBe('decision-tree');

      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          system: expect.stringContaining('meeting decision tree generator'),
        }),
      );
      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          system: expect.stringContaining('edgeType "smoothstep"'),
        }),
      );
      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          system: expect.not.stringContaining('edgeType "default"'),
        }),
      );
    });

    it.each([
      ['en', false, 'English'],
      ['en', true, 'English'],
      ['ko', true, 'Korean'],
      ['ja-JP', false, 'Japanese'],
    ])('requires %s session language with no model context (decision-tree=%s)', async (language, decisionTree, label) => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      await provider.structurize('Speech can contain technical terms.', [], [], undefined, undefined, decisionTree, undefined, language);

      expect(mockAnthropicCreate).toHaveBeenCalledWith(expect.objectContaining({
        system: expect.stringContaining(`node labels and text MUST be written in ${label}, the language selected for this meeting`),
      }));
    });

    it('includes visual commit cursor and overlap policy in the user prompt', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      await provider.structurize(
        '신규 발화입니다',
        [],
        [],
        undefined,
        undefined,
        true,
        {
          sessionId: 'sess-1',
          runIndex: 2,
          compressedTree: '- node-1: 기존 논점',
          reasoningHistory: [],
          previousStrategy: 'decision-tree',
          totalNodeCount: 1,
          totalEdgeCount: 0,
          overlapContext: '직전 발화의 마지막 문장입니다',
          visualCommitPolicy: {
            debounceMs: 15_000,
            overlapWindowMs: 30_000,
            overlapSegmentLimit: 5,
          },
        },
      );

      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [
            {
              role: 'user',
              content: expect.stringContaining('[Commit Rules] debounce=15000ms'),
            },
          ],
        }),
      );
      const userPrompt = mockAnthropicCreate.mock.calls[0][0].messages[0].content;
      expect(userPrompt).toContain('commitAction: create|update|merge|ignore|pending');
      expect(userPrompt).toContain('Use "pending" for filler/low-confidence');
      expect(userPrompt).toContain('Include processedUntilMs');
      expect(userPrompt).toContain('[Overlap Context]');
      expect(userPrompt).toContain('직전 발화의 마지막 문장입니다');
      expect(userPrompt).toContain('do not recreate as new facts');
    });

    it('includes decision-tree visual commit fields and raw transcript summary rules in the system prompt', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      await provider.structurize('사용자가 말한 원문입니다', [], [], undefined, undefined, true, {
        sessionId: 'sess-1',
        runIndex: 3,
        compressedTree: '',
        reasoningHistory: [],
        previousStrategy: 'decision-tree',
        totalNodeCount: 0,
        totalEdgeCount: 0,
        visualCommitPolicy: {
          debounceMs: 15_000,
          overlapWindowMs: 30_000,
          overlapSegmentLimit: 5,
        },
      });

      const systemPrompt = mockAnthropicCreate.mock.calls[0][0].system as string;
      expect(systemPrompt).toContain('"processedUntilTranscriptId"');
      expect(systemPrompt).toContain('"commitAction": "create|update|merge|ignore|pending"');
      expect(systemPrompt).toContain('"pendingFacts": []');
      expect(systemPrompt).toContain('Canvas labels MUST be contextual summaries, not raw transcript copies');
      expect(systemPrompt).toContain('candidate facts and choose create/update/merge/ignore/pending');
      expect(systemPrompt).toContain('sourceTranscriptIds');
    });

    it('should use standard system prompt when mindmapMode is false', async () => {
      mockAnthropicCreate.mockResolvedValue(validAnthropicResponse);

      await provider.structurize('text', [], [], undefined, undefined, false);

      expect(mockAnthropicCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          system: expect.stringContaining('meeting diagram assistant'),
        }),
      );
    });
  });

  // ==========================================================================
  // JSON parsing edge cases (via structurize)
  // ==========================================================================

  describe('JSON parsing (via structurize)', () => {
    it('should strip markdown code fences from response', async () => {
      mockAnthropicCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '```json\n{"additions":[],"modifications":[{"id":"n1","updates":{"label":"Updated"}}],"removals":["n2"],"detectedStrategy":"mindmap"}\n```',
          },
        ],
      });

      const result = await provider.structurize('text', [], []);
      expect(result.modifications).toHaveLength(1);
      expect(result.removals).toEqual(['n2']);
      expect(result.detectedStrategy).toBe('mindmap');
    });

    it('accepts decision-tree as a detected strategy', async () => {
      mockAnthropicCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '{"additions":[],"modifications":[],"removals":[],"detectedStrategy":"decision-tree"}',
          },
        ],
      });

      const result = await provider.structurize('text', [], []);
      expect(result.detectedStrategy).toBe('decision-tree');
    });

    it('accepts a cited topic update returned as data and resolves its existing-node reference', async () => {
      mockAnthropicCreate.mockResolvedValue({ content: [{ type: 'text', text: JSON.stringify({
        modifications: [null, { id: 'N1', data: { text: '공개일 정정', sourceTranscriptIds: ['T2'] } }],
      }) }] });
      const result = await provider.structurize('정정합니다.', [{ id: 'stored-topic', label: '공개 일정' }], []);
      expect(result.modifications).toEqual([{ id: 'stored-topic', updates: { text: '공개일 정정', sourceTranscriptIds: ['T2'] } }]);
    });

    it('preserves visual commit cursor and pending facts from the AI response', async () => {
      mockAnthropicCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              reasoning: 'partial sentence, keep pending',
              processedUntilTranscriptId: 'tr-42',
              processedUntilMs: 12_340,
              commitAction: 'pending',
              pendingFacts: [{ text: '문장이 아직 끝나지 않음', confidence: 0.42 }],
              additions: [],
              modifications: [],
              removals: [],
              detectedStrategy: 'decision-tree',
            }),
          },
        ],
      });

      const result = await provider.structurize('text', [], []);

      expect(result).toMatchObject({
        processedUntilTranscriptId: 'tr-42',
        processedUntilMs: 12_340,
        commitAction: 'pending',
        pendingFacts: [{ text: '문장이 아직 끝나지 않음', confidence: 0.42 }],
      });
    });

    it('should default to hybrid for unknown detectedStrategy', async () => {
      mockAnthropicCreate.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: '{"additions":[],"modifications":[],"removals":[],"detectedStrategy":"unknown"}',
          },
        ],
      });

      const result = await provider.structurize('text', [], []);
      expect(result.detectedStrategy).toBe('hybrid');
    });

    it.each(['Sorry, I cannot process that.', '{"additions": ]}', '{}', ''])(
      'reports malformed model output %s as a failure', async (text) => {
        mockAnthropicCreate.mockResolvedValue({ content: [{ type: 'text', text }] });

        await expect(provider.structurize('text', [], [])).rejects.toThrow();
      },
    );

    it('accepts a valid result with no canvas changes', async () => {
      mockAnthropicCreate.mockResolvedValue({
        content: [{
          type: 'text',
          text: '{"additions":[],"modifications":[],"removals":[],"commitAction":"ignore"}',
        }],
      });
      await expect(provider.structurize('text', [], [])).resolves.toMatchObject({
        additions: [], modifications: [], removals: [], commitAction: 'ignore',
      });
    });
  });
});
