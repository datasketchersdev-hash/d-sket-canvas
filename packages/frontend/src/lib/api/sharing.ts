/**
 * Sharing API
 * BUG-SHARE-VIEWER-001: 공유 링크 뷰어를 위한 API 함수
 *
 * #566: ShareApiError를 ApiError 서브클래스로 통합, 중복 try-catch 제거
 */

import { api, ApiError } from './client';
// BE 응답은 JSON Canvas 1.0 형식 (x/y 플랫 구조, data 필드 없음)
// FE ReactFlow 형식 변환은 fromJSONCanvasNode/Edge 사용
import type { JSONCanvasNode, JSONCanvasEdge } from './transformers';

export type ShareLinkRole = 'owner' | 'editor' | 'commenter' | 'viewer';

// ─── 응답 DTO ────────────────────────────────────────────────────────────────

export interface ShareViewerResponse {
  canvasId: string;
  title: string;
  description: string | null;
  /** JSON Canvas 1.0 형식 — fromJSONCanvasNode()로 React Flow 형식으로 변환 필요 */
  nodes: JSONCanvasNode[];
  /** JSON Canvas 1.0 형식 — fromJSONCanvasEdge()로 React Flow 형식으로 변환 필요 */
  edges: JSONCanvasEdge[];
  role: ShareLinkRole;
}

export interface AccessShareLinkResponse {
  requiresPassword: boolean;
  canvas?: {
    id: string;
    name: string;
    description: string | null;
  };
  role: ShareLinkRole;
}

// ─── 에러 타입 ──────────────────────────────────────────────────────────────
// #566: ApiError 서브클래스 — 기존 `instanceof ShareApiError` 체크 호환 유지

export class ShareApiError extends ApiError {
  constructor(status: number, message: string) {
    super(message, status);
    this.name = 'ShareApiError';
  }
}

/**
 * api 클라이언트가 던지는 ApiError를 ShareApiError로 래핑.
 * 3개 API 함수의 동일한 try-catch 보일러플레이트를 제거한다.
 */
async function shareRequest<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (err) {
    if (err instanceof ApiError) {
      throw new ShareApiError(err.status, err.message);
    }
    const message = err instanceof Error ? err.message : 'Unknown error';
    throw new ShareApiError(500, message);
  }
}

// ─── API 함수 ────────────────────────────────────────────────────────────────

/**
 * 공유 링크로 캔버스 전체 데이터 조회 (비로그인 가능)
 * GET /api/v1/canvas/share/:shareId
 *
 * 에러 코드:
 * - 404: 링크 없음
 * - 403: 비활성 또는 비밀번호 보호 링크
 * - 410: 만료됨 (GoneException)
 */
export function getSharedCanvas(shareId: string, signal?: AbortSignal): Promise<ShareViewerResponse> {
  return shareRequest(() =>
    api.get<ShareViewerResponse>(`/canvas/share/${shareId}`, { skipAuth: true, signal }),
  );
}

/**
 * 공유 링크 기본 정보 접근 (비로그인 가능) — 비밀번호 보호 링크 체크용
 * POST /api/v1/share/:token
 */
export function accessShareLink(token: string): Promise<AccessShareLinkResponse> {
  return shareRequest(() =>
    api.post<AccessShareLinkResponse>(`/share/${token}`, undefined, { skipAuth: true }),
  );
}

/**
 * 비밀번호 보호 공유 링크 인증
 * POST /api/v1/share/:token/verify
 *
 * #311: CSRF 방어 — SameSite cookie + X-Requested-With 헤더 (서버에서 검증)
 */
export function verifyShareLinkPassword(
  token: string,
  password: string,
): Promise<AccessShareLinkResponse> {
  return shareRequest(() =>
    api.post<AccessShareLinkResponse>(
      `/share/${token}/verify`,
      { password },
      {
        skipAuth: true,
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
    ),
  );
}
