/**
 * Support API — Tawk.to 위젯 설정 조회
 * #909: 인증 불필요한 공개 엔드포인트
 */

import { api } from './client';

export interface SupportConfig {
  propertyId: string;
  widgetId: string;
  enabled: boolean;
}

/**
 * GET /support/config
 * Tawk.to 위젯 설정을 서버에서 조회합니다.
 * 인증 불필요 (skipAuth: true).
 */
export async function getSupportConfig(): Promise<SupportConfig> {
  return api.get<SupportConfig>('/support/config', { skipAuth: true });
}
