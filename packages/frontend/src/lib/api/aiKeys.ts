/**
 * AI BYOK (Bring Your Own Key) API
 * AI-BYOK-001: 사용자 AI API Key 등록/조회/삭제
 *
 * BUG-AIKEYS-401: 직접 fetch() 사용 시 Authorization 헤더 누락 → apiRequest 공통 유틸로 교체
 */

import { apiRequest } from './client';

export type AIProvider = 'anthropic' | 'openai' | 'gemini';

export interface AIKeyInfo {
  provider: AIProvider;
  maskedKey: string; // e.g. "sk-ant-****1234"
  createdAt: string;
}

export interface RegisterAIKeyRequest {
  provider: AIProvider;
  apiKey: string;
}

/**
 * 등록된 AI 키 목록 조회 (마스킹)
 */
export async function getAIKeys(): Promise<AIKeyInfo[]> {
  try {
    return await apiRequest<AIKeyInfo[]>('/ai/keys');
  } catch (err: unknown) {
    // 404 = 키 없음 (정상)
    if (err instanceof Error && err.message.includes('404')) return [];
    throw err;
  }
}

/**
 * AI 키 등록
 */
export async function registerAIKey(data: RegisterAIKeyRequest): Promise<AIKeyInfo> {
  return apiRequest<AIKeyInfo>('/ai/keys', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * AI 키 삭제
 */
export async function deleteAIKey(provider: AIProvider): Promise<void> {
  await apiRequest<void>(`/ai/keys/${provider}`, {
    method: 'DELETE',
  });
}
