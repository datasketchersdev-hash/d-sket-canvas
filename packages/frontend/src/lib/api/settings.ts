/**
 * User Settings API
 * GET/PATCH /users/me/settings — 서버 설정 동기화
 */

import { apiRequest } from './client';

export interface ServerSettings {
  theme: 'light' | 'dark' | 'system';
  language: string;
  notifications: { email: boolean; push: boolean };
  aiPromptStrategy: 'summarize' | 'raw';
  speechLanguage?: 'ko' | 'en' | 'ja';
}

export type UpdateSettingsRequest = Partial<ServerSettings>;

export async function getSettings(): Promise<ServerSettings> {
  return apiRequest<ServerSettings>('/users/me/settings');
}

export async function updateSettings(data: UpdateSettingsRequest): Promise<ServerSettings> {
  return apiRequest<ServerSettings>('/users/me/settings', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}
