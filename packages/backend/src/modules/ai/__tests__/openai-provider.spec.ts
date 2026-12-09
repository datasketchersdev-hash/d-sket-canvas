/**
 * OpenAIProvider Unit Tests (#1113)
 *
 * Covers:
 *   - OPENAI_BASE_URL configuration (proxy vs default endpoint)
 *   - Per-tier model resolution (OPENAI_MODEL_FAST/STANDARD/PREMIUM)
 *   - Legacy OPENAI_MODEL fallback
 *   - BYOK dynamic model override (uses same model for all tiers)
 *   - Embedding provider uses OPENAI_EMBEDDING_BASE_URL (separate from LLM)
 */

import { ConfigService } from '@nestjs/config';
import { OpenAIProvider } from '../providers/openai.provider';
import { OpenAIEmbeddingProvider } from '../../meeting/structuring/embedding/openai-embedding.provider';

// Minimal ConfigService factory
function makeConfig(overrides: Record<string, string | undefined> = {}): ConfigService {
  return {
    get: jest.fn((key: string, defaultVal?): unknown => {
      return overrides[key] ?? defaultVal;
    }),
  } as unknown as ConfigService;
}

// Spy on OpenAI constructor to capture init options
jest.mock('openai', () => {
  const MockOpenAI = jest.fn().mockImplementation((opts: Record<string, unknown>) => ({
    _opts: opts,
    chat: { completions: { stream: jest.fn(), create: jest.fn() } },
  }));
  return { default: MockOpenAI, APIError: class extends Error {} };
});

import OpenAI from 'openai';
const MockOpenAI = OpenAI as unknown as jest.Mock;

describe('OpenAIProvider — baseURL & model tier (#1113)', () => {
  beforeEach(() => {
    MockOpenAI.mockClear();
  });

  describe('OPENAI_BASE_URL', () => {
    it('should initialize OpenAI client with proxy baseURL when OPENAI_BASE_URL is set', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_BASE_URL: 'http://127.0.0.1:10531/v1',
      });
      new OpenAIProvider(config);
      expect(MockOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({ baseURL: 'http://127.0.0.1:10531/v1' }),
      );
    });

    it('should initialize without baseURL when OPENAI_BASE_URL is not set', () => {
      const config = makeConfig({ OPENAI_API_KEY: 'sk-test' });
      new OpenAIProvider(config);
      expect(MockOpenAI).toHaveBeenCalledWith(expect.objectContaining({ baseURL: undefined }));
    });

    it('should not initialize client when OPENAI_API_KEY is missing', () => {
      const config = makeConfig({});
      const provider = new OpenAIProvider(config);
      expect(provider.isAvailable).toBe(false);
      expect(MockOpenAI).not.toHaveBeenCalled();
    });
  });

  describe('Per-tier model resolution', () => {
    it('should use per-tier env vars when set', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL_FAST: 'gpt-4o-mini',
        OPENAI_MODEL_STANDARD: 'gpt-5.4',
        OPENAI_MODEL_PREMIUM: 'gpt-5.5',
      });
      const provider = new OpenAIProvider(config);
      // Access internal state via resolveModel (private — cast to any)
      const p = provider as unknown as { resolveModel(tier?: string): string };
      expect(p.resolveModel('fast')).toBe('gpt-4o-mini');
      expect(p.resolveModel('standard')).toBe('gpt-5.4');
      expect(p.resolveModel('premium')).toBe('gpt-5.5');
    });

    it('should fall back to hardcoded defaults when no env vars set', () => {
      const config = makeConfig({ OPENAI_API_KEY: 'sk-test' });
      const provider = new OpenAIProvider(config);
      const p = provider as unknown as { resolveModel(tier?: string): string };
      expect(p.resolveModel('fast')).toBe('gpt-4o-mini');
      expect(p.resolveModel('standard')).toBe('gpt-4o');
      expect(p.resolveModel('premium')).toBe('gpt-4o');
    });

    it('should use legacy OPENAI_MODEL as default for all tiers', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL: 'gpt-4-turbo',
      });
      const provider = new OpenAIProvider(config);
      const p = provider as unknown as { resolveModel(tier?: string): string };
      expect(p.resolveModel('fast')).toBe('gpt-4-turbo');
      expect(p.resolveModel('standard')).toBe('gpt-4-turbo');
      expect(p.resolveModel('premium')).toBe('gpt-4-turbo');
    });

    it('per-tier env vars override legacy OPENAI_MODEL', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL: 'gpt-4-turbo',
        OPENAI_MODEL_STANDARD: 'gpt-5.4',
      });
      const provider = new OpenAIProvider(config);
      const p = provider as unknown as { resolveModel(tier?: string): string };
      // standard overridden, others fall back to legacy
      expect(p.resolveModel('standard')).toBe('gpt-5.4');
      expect(p.resolveModel('fast')).toBe('gpt-4-turbo');
    });

    it('should return standard model when no tier is specified', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL_STANDARD: 'gpt-5.4',
      });
      const provider = new OpenAIProvider(config);
      const p = provider as unknown as { resolveModel(tier?: string): string };
      expect(p.resolveModel()).toBe('gpt-5.4');
    });
  });

  describe('BYOK dynamic model override', () => {
    it('should use dynamicModel for all tiers when provided', () => {
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL_FAST: 'gpt-4o-mini',
        OPENAI_MODEL_STANDARD: 'gpt-4o',
      });
      const provider = new OpenAIProvider(config, 'sk-byok', 'gpt-4o-custom');
      const p = provider as unknown as { resolveModel(tier?: string): string };
      expect(p.resolveModel('fast')).toBe('gpt-4o-custom');
      expect(p.resolveModel('standard')).toBe('gpt-4o-custom');
      expect(p.resolveModel('premium')).toBe('gpt-4o-custom');
      expect(p.resolveModel()).toBe('gpt-4o-custom');
    });

    it('should use dynamicApiKey over OPENAI_API_KEY', () => {
      const config = makeConfig({ OPENAI_API_KEY: 'sk-env-key' });
      new OpenAIProvider(config, 'sk-byok-key');
      expect(MockOpenAI).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'sk-byok-key' }));
    });

    it('should use dynamicModel even when it matches the standard tier model (#1126)', () => {
      // Edge case: BYOK user specifies 'gpt-4o' which happens to equal OPENAI_MODEL_STANDARD.
      // The old heuristic (defaultModelId !== tierModels.standard) would fall through to
      // tier routing. isByokOverride must return dynamicModel for all tiers regardless.
      const config = makeConfig({
        OPENAI_API_KEY: 'sk-test',
        OPENAI_MODEL_FAST: 'gpt-4o-mini',
        OPENAI_MODEL_STANDARD: 'gpt-4o',
        OPENAI_MODEL_PREMIUM: 'gpt-4o',
      });
      const provider = new OpenAIProvider(config, 'sk-byok', 'gpt-4o');
      const p = provider as unknown as { resolveModel(tier?: string): string };
      // All tiers must return the BYOK-specified model
      expect(p.resolveModel('fast')).toBe('gpt-4o');
      expect(p.resolveModel('standard')).toBe('gpt-4o');
      expect(p.resolveModel('premium')).toBe('gpt-4o');
      expect(p.resolveModel()).toBe('gpt-4o');
    });
  });
});

const mockEmbeddingMetrics = {
  recordApiCall: jest.fn().mockResolvedValue(undefined),
  recordCacheResult: jest.fn().mockResolvedValue(undefined),
} as unknown as import('../../meeting/structuring/embedding/embedding-metrics.service').EmbeddingMetricsService;

describe('OpenAIEmbeddingProvider — OPENAI_EMBEDDING_BASE_URL (#1113)', () => {
  it('should use OPENAI_EMBEDDING_BASE_URL when set', () => {
    const config = makeConfig({
      OPENAI_API_KEY: 'sk-test',
      OPENAI_EMBEDDING_BASE_URL: 'https://custom-embedding.example.com',
    });
    const provider = new OpenAIEmbeddingProvider(config, mockEmbeddingMetrics);
    const p = provider as unknown as { baseUrl: string };
    expect(p.baseUrl).toBe('https://custom-embedding.example.com');
  });

  it('should default to https://api.openai.com when OPENAI_EMBEDDING_BASE_URL is not set', () => {
    const config = makeConfig({ OPENAI_API_KEY: 'sk-test' });
    const provider = new OpenAIEmbeddingProvider(config, mockEmbeddingMetrics);
    const p = provider as unknown as { baseUrl: string };
    expect(p.baseUrl).toBe('https://api.openai.com');
  });

  it('should NOT use OPENAI_BASE_URL for embedding (separate env)', () => {
    const config = makeConfig({
      OPENAI_API_KEY: 'sk-test',
      OPENAI_BASE_URL: 'http://127.0.0.1:10531/v1',
      // OPENAI_EMBEDDING_BASE_URL not set → should default
    });
    const provider = new OpenAIEmbeddingProvider(config, mockEmbeddingMetrics);
    const p = provider as unknown as { baseUrl: string };
    expect(p.baseUrl).toBe('https://api.openai.com');
  });
});
