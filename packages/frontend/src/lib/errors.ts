/**
 * BE 에러 코드 → 한국어 사용자 메시지 매핑
 * packages/backend/src/common/errors/error-codes.ts 와 동기화 유지
 */
export const ERROR_MESSAGES: Record<string, string> = {
  // Auth
  UNAUTHORIZED: '로그인이 필요합니다.',
  TOKEN_EXPIRED: '세션이 만료되었습니다. 다시 로그인해 주세요.',

  // Credit
  CREDIT_INSUFFICIENT: 'AI 크레딧이 부족합니다. 크레딧을 충전해 주세요.',

  // Canvas
  CANVAS_NOT_FOUND: '캔버스를 찾을 수 없습니다.',
  CANVAS_ACCESS_DENIED: '이 캔버스에 접근할 권한이 없습니다.',
  CANVAS_EMPTY: '캔버스가 비어 있습니다.',

  // Folder
  FOLDER_NOT_FOUND: '폴더를 찾을 수 없습니다.',
  FOLDER_ACCESS_DENIED: '이 폴더에 접근할 권한이 없습니다.',
  FOLDER_CONFLICT: '같은 이름의 폴더가 이미 존재합니다.',
  FOLDER_DEPTH_EXCEEDED: '폴더 중첩 깊이 제한을 초과했습니다.',
  FOLDER_CIRCULAR_REFERENCE: '폴더를 자기 자신 안으로 이동할 수 없습니다.',
  FOLDER_CROSS_WORKSPACE: '다른 워크스페이스의 폴더로 이동할 수 없습니다.',

  // Workspace
  WORKSPACE_NOT_FOUND: '워크스페이스를 찾을 수 없습니다.',
  WORKSPACE_ACCESS_DENIED: '이 워크스페이스에 접근할 권한이 없습니다.',
  WORKSPACE_CONFLICT: '같은 이름의 워크스페이스가 이미 존재합니다.',
  WORKSPACE_MEMBER_NOT_FOUND: '워크스페이스 멤버를 찾을 수 없습니다.',
  WORKSPACE_MEMBER_ALREADY_EXISTS: '이미 워크스페이스 멤버입니다.',
  WORKSPACE_OWNER_REQUIRED: '워크스페이스 소유자만 이 작업을 수행할 수 있습니다.',
  WORKSPACE_DEFAULT_DELETE: '기본 워크스페이스는 삭제할 수 없습니다.',

  // Template
  TEMPLATE_NOT_FOUND: '템플릿을 찾을 수 없습니다.',
  TEMPLATE_ACCESS_DENIED: '이 템플릿에 접근할 권한이 없습니다.',

  // User
  USER_NOT_FOUND: '사용자를 찾을 수 없습니다.',

  // Plan
  PRO_PLAN_REQUIRED: 'Pro 플랜이 필요한 기능입니다.',
  PLAN_CANVAS_LIMIT: '현재 플랜의 캔버스 생성 한도에 도달했습니다.',
  PLAN_WORKSPACE_LIMIT: '현재 플랜의 워크스페이스 한도에 도달했습니다.',
  PLAN_TEAM_MEMBER_LIMIT: '현재 플랜의 팀 멤버 한도에 도달했습니다.',
  PLAN_STORAGE_LIMIT: '저장 공간 한도에 도달했습니다.',

  // Share
  SHARE_LINK_EXPIRED: '공유 링크가 만료되었습니다.',
  SHARE_LINK_REVOKED: '공유 링크가 취소되었습니다.',
  SHARE_LINK_PASSWORD_REQUIRED: '이 링크에 접근하려면 비밀번호가 필요합니다.',

  // AI
  AI_GENERATION_FAILED: 'AI 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.',
  AI_OVERLOADED: 'AI 서버가 과부하 상태입니다. 잠시 후 다시 시도해 주세요.',

  // URL
  URL_TIMEOUT: 'URL 요청 시간이 초과되었습니다.',
  URL_UNREACHABLE: '해당 URL에 접근할 수 없습니다.',
  HOST_UNRESOLVABLE: '도메인을 찾을 수 없습니다.',
  HOST_PRIVATE_NETWORK: '내부 네트워크 주소는 사용할 수 없습니다.',

  // Generic
  NOT_FOUND: '요청한 항목을 찾을 수 없습니다.',
  ACCESS_DENIED: '접근 권한이 없습니다.',
  CONFLICT: '이미 존재하는 항목입니다.',
  VALIDATION_ERROR: '입력값을 확인해 주세요.',
  INTERNAL_ERROR: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  RATE_LIMIT_EXCEEDED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
};

/**
 * ApiError 또는 일반 에러에서 사용자에게 표시할 메시지 반환
 */
export function getErrorMessage(error: unknown, fallback = '오류가 발생했습니다.'): string {
  if (!error || typeof error !== 'object') return fallback;

  // ApiError 형태 (code 필드 있음)
  const err = error as { code?: string; message?: string; status?: number };

  if (err.code && ERROR_MESSAGES[err.code]) {
    return ERROR_MESSAGES[err.code] as string;
  }

  // HTTP 상태 코드 기반 fallback
  if (err.status === 401) return ERROR_MESSAGES.UNAUTHORIZED as string;
  if (err.status === 403) return ERROR_MESSAGES.ACCESS_DENIED as string;
  if (err.status === 404) return ERROR_MESSAGES.NOT_FOUND as string;
  if (err.status === 409) return ERROR_MESSAGES.CONFLICT as string;
  if (err.status === 422) return ERROR_MESSAGES.VALIDATION_ERROR as string;
  if (err.status === 429) return ERROR_MESSAGES.RATE_LIMIT_EXCEEDED as string;
  if (err.status && err.status >= 500) return ERROR_MESSAGES.INTERNAL_ERROR as string;

  if (err.message && err.message !== 'Unknown error') return err.message;

  return fallback;
}

/**
 * 플랜 제한 에러인지 확인 — 업그레이드 유도 UI용
 */
export function isPlanLimitError(error: unknown): boolean {
  const err = error as { code?: string };
  return !!(
    err?.code &&
    [
      'PRO_PLAN_REQUIRED',
      'PLAN_CANVAS_LIMIT',
      'PLAN_WORKSPACE_LIMIT',
      'PLAN_TEAM_MEMBER_LIMIT',
      'PLAN_STORAGE_LIMIT',
    ].includes(err.code)
  );
}
