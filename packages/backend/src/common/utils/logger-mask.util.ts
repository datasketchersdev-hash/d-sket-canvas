/**
 * Logger masking utilities (#1132)
 *
 * 로그 출력 전에 민감정보를 안전한 표현으로 변환한다.
 * 자세한 사용 가이드는 packages/backend/docs/logging-guide.md 참조.
 */

import { createHash } from 'crypto';

/**
 * API key를 안전한 short form으로 마스킹.
 *
 * - 12자 미만: 길이만 노출
 * - 12자 이상: 앞 4자 + ... + 뒤 4자 + 길이
 *
 * @example
 * maskApiKey('sk-ant-api03-AbCdEf...xYz')
 * // → "sk-a...0xYz (len=42)"
 */
export function maskApiKey(key: string | null | undefined): string {
  if (!key) return '<empty>';
  const len = key.length;
  if (len < 12) return `<short> (len=${len})`;
  return `${key.slice(0, 4)}...${key.slice(-4)} (len=${len})`;
}

/**
 * 사용자 입력을 SHA-256 해시 + 길이로 변환.
 * 동일 입력은 동일 해시이므로 prod 로그 상관관계 분석 가능하면서도 본문 노출은 없음.
 *
 * @example
 * hashUserInput('회의 요약해줘')
 * // → "sha256:7f3c9a...e21c (len=9)"
 */
export function hashUserInput(text: string | null | undefined): string {
  if (text == null) return '<null>';
  if (text === '') return '<empty>';
  const hash = createHash('sha256').update(text, 'utf8').digest('hex');
  return `sha256:${hash.slice(0, 8)}...${hash.slice(-4)} (len=${text.length})`;
}

/**
 * DEBUG 레벨용 텍스트 요약. prod 비활성 환경에서만 사용해야 함.
 * 처음 maxChars만 표시하고 나머지는 길이로 대체.
 *
 * 주의: 이 함수의 출력은 일부 평문을 포함하므로 prod INFO/WARN/ERROR에 사용 금지.
 *
 * @example
 * summarizeText('오늘 회의에서는 1분기 매출 결과를...', 10)
 * // → "오늘 회의에서는 1분... [+1240 chars]"
 */
export function summarizeText(text: string | null | undefined, maxChars: number = 80): string {
  if (text == null) return '<null>';
  if (text === '') return '<empty>';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}... [+${text.length - maxChars} chars]`;
}

/**
 * 객체에서 민감 키를 마스킹한 새 객체 반환.
 * 기본 차단 키: apiKey, password, token, secret, authorization, cookie
 *
 * @example
 * maskObject({ userId: 'u1', apiKey: 'sk-...', count: 3 })
 * // → { userId: 'u1', apiKey: '<masked>', count: 3 }
 */
const DEFAULT_SENSITIVE_KEYS = [
  'apikey',
  'api_key',
  'password',
  'token',
  'secret',
  'authorization',
  'cookie',
  'refreshtoken',
  'refresh_token',
  'accesstoken',
  'access_token',
  'byokapikey',
  'byok_api_key',
];

export function maskObject<T extends Record<string, unknown>>(
  obj: T,
  extraKeys: string[] = [],
): Record<string, unknown> {
  const blocked = new Set([...DEFAULT_SENSITIVE_KEYS, ...extraKeys.map(k => k.toLowerCase())]);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (blocked.has(key.toLowerCase())) {
      result[key] = typeof value === 'string' ? `<masked len=${value.length}>` : '<masked>';
    } else {
      result[key] = value;
    }
  }
  return result;
}
