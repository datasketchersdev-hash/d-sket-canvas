/**
 * @module providerModels
 * @description AI provider and model registry.
 *
 * Contains the canonical list of supported LLM providers and their models,
 * including capability metadata (streaming, vision, reasoning, token limits).
 *
 * This module is project-specific (BYOK configuration) and is **not** intended
 * for SDK extraction. It remains in the application layer.
 *
 * @see https://git.data-sketchers.dev/d-sket/core/d-sket-canvas/-/issues/918
 */

/**
 * Supported AI provider identifiers.
 * @public
 */
export type AIProvider = 'anthropic' | 'openai' | 'gemini';

/**
 * Capability flags for a specific model.
 * @public
 */
export interface ModelCapabilities {
  /** Server-sent events / token streaming */
  streaming: boolean;
  /** Image input support */
  vision: boolean;
  /** Extended chain-of-thought / reasoning mode */
  reasoning: boolean;
  /** Maximum output tokens for generation */
  maxOutputTokens: number;
}

/**
 * Metadata for a single AI model.
 * @public
 */
export interface ModelInfo {
  /** Unique model identifier (e.g. `'claude-sonnet-4-20250514'`) */
  id: string;
  /** Human-readable display name */
  label: string;
  /** Optional short description */
  description?: string;
  /** Model capabilities */
  capabilities?: ModelCapabilities;
}

export const PROVIDER_MODELS: Record<AIProvider, ModelInfo[]> = {
  anthropic: [
    {
      id: 'claude-sonnet-4-20250514',
      label: 'Claude Sonnet 4',
      description: '권장 밸런스',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: false,
        maxOutputTokens: 16000,
      },
    },
    {
      id: 'claude-haiku-4-5-20251001',
      label: 'Claude Haiku 4.5',
      description: '빠름',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: false,
        maxOutputTokens: 8192,
      },
    },
    {
      id: 'claude-opus-4-20250514',
      label: 'Claude Opus 4',
      description: '최고 성능',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: true,
        maxOutputTokens: 32000,
      },
    },
  ],
  openai: [
    {
      id: 'gpt-4o',
      label: 'GPT-4o',
      description: '기본',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: false,
        maxOutputTokens: 16384,
      },
    },
    {
      id: 'gpt-4o-mini',
      label: 'GPT-4o Mini',
      description: '빠름',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: false,
        maxOutputTokens: 16384,
      },
    },
    {
      id: 'o3-mini',
      label: 'o3-mini',
      description: '추론',
      capabilities: {
        streaming: true,
        vision: false,
        reasoning: true,
        maxOutputTokens: 65536,
      },
    },
  ],
  gemini: [
    {
      id: 'gemini-2.5-flash',
      label: 'Gemini 2.5 Flash',
      description: '기본',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: false,
        maxOutputTokens: 8192,
      },
    },
    {
      id: 'gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      description: '최고 성능',
      capabilities: {
        streaming: true,
        vision: true,
        reasoning: true,
        maxOutputTokens: 65536,
      },
    },
  ],
};

export const PROVIDER_INFO: Record<AIProvider, { label: string; color: string }> = {
  anthropic: { label: 'Anthropic', color: 'text-orange-500' },
  openai: { label: 'OpenAI', color: 'text-green-500' },
  gemini: { label: 'Google Gemini', color: 'text-blue-500' },
};

/** 모든 프로바이더 목록 (순서 고정) */
export const ALL_PROVIDERS: AIProvider[] = ['anthropic', 'openai', 'gemini'];

/**
 * 특정 프로바이더의 기본 모델 ID 반환
 */
export function getDefaultModel(provider: AIProvider): string {
  return PROVIDER_MODELS[provider][0]?.id ?? '';
}
