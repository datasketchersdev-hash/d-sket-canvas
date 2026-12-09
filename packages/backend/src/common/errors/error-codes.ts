/**
 * Application-wide error codes for i18n-friendly error responses.
 *
 * These codes are included in all error responses as `errorCode`.
 * The frontend translates these codes into the user's locale.
 *
 * Naming convention: {DOMAIN}_{DETAIL}
 * Generic codes (NOT_FOUND, ACCESS_DENIED, CONFLICT) are used as fallbacks
 * in HttpExceptionFilter when no domain-specific code is available.
 */
export enum ErrorCode {
  // ── Auth ────────────────────────────────────────────────────────────────────
  UNAUTHORIZED = 'UNAUTHORIZED',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',

  // ── Credit ──────────────────────────────────────────────────────────────────
  CREDIT_INSUFFICIENT = 'CREDIT_INSUFFICIENT',

  // ── Canvas ──────────────────────────────────────────────────────────────────
  CANVAS_NOT_FOUND = 'CANVAS_NOT_FOUND',
  CANVAS_ACCESS_DENIED = 'CANVAS_ACCESS_DENIED',
  CANVAS_EMPTY = 'CANVAS_EMPTY',

  // ── Folder (#106) ───────────────────────────────────────────────────────────
  FOLDER_NOT_FOUND = 'FOLDER_NOT_FOUND',
  FOLDER_ACCESS_DENIED = 'FOLDER_ACCESS_DENIED',
  FOLDER_CONFLICT = 'FOLDER_CONFLICT',
  FOLDER_DEPTH_EXCEEDED = 'FOLDER_DEPTH_EXCEEDED',
  FOLDER_CIRCULAR_REFERENCE = 'FOLDER_CIRCULAR_REFERENCE',
  FOLDER_CROSS_WORKSPACE = 'FOLDER_CROSS_WORKSPACE',

  // ── Workspace (#106) ────────────────────────────────────────────────────────
  WORKSPACE_NOT_FOUND = 'WORKSPACE_NOT_FOUND',
  WORKSPACE_ACCESS_DENIED = 'WORKSPACE_ACCESS_DENIED',
  WORKSPACE_CONFLICT = 'WORKSPACE_CONFLICT',
  WORKSPACE_MEMBER_NOT_FOUND = 'WORKSPACE_MEMBER_NOT_FOUND',
  WORKSPACE_MEMBER_ALREADY_EXISTS = 'WORKSPACE_MEMBER_ALREADY_EXISTS',
  WORKSPACE_OWNER_REQUIRED = 'WORKSPACE_OWNER_REQUIRED',
  WORKSPACE_DEFAULT_DELETE = 'WORKSPACE_DEFAULT_DELETE',

  // ── Template (#106) ─────────────────────────────────────────────────────────
  TEMPLATE_NOT_FOUND = 'TEMPLATE_NOT_FOUND',
  TEMPLATE_ACCESS_DENIED = 'TEMPLATE_ACCESS_DENIED',

  // ── User (#106) ─────────────────────────────────────────────────────────────
  USER_NOT_FOUND = 'USER_NOT_FOUND',

  // ── Plan ────────────────────────────────────────────────────────────────────
  PRO_PLAN_REQUIRED = 'PRO_PLAN_REQUIRED',
  PLAN_CANVAS_LIMIT = 'PLAN_CANVAS_LIMIT',
  PLAN_WORKSPACE_LIMIT = 'PLAN_WORKSPACE_LIMIT',
  PLAN_TEAM_MEMBER_LIMIT = 'PLAN_TEAM_MEMBER_LIMIT',
  PLAN_STORAGE_LIMIT = 'PLAN_STORAGE_LIMIT',

  // ── Share ────────────────────────────────────────────────────────────────────
  SHARE_LINK_EXPIRED = 'SHARE_LINK_EXPIRED',
  SHARE_LINK_REVOKED = 'SHARE_LINK_REVOKED',
  SHARE_LINK_PASSWORD_REQUIRED = 'SHARE_LINK_PASSWORD_REQUIRED',

  // ── AI ──────────────────────────────────────────────────────────────────────
  AI_GENERATION_FAILED = 'AI_GENERATION_FAILED',
  AI_OVERLOADED = 'AI_OVERLOADED',
  AI_RATE_LIMIT_EXCEEDED = 'AI_RATE_LIMIT_EXCEEDED',
  AI_MONTHLY_CAP_EXCEEDED = 'AI_MONTHLY_CAP_EXCEEDED',
  AI_GENERATION_ERROR = 'AI_GENERATION_ERROR',

  // ── URL (canvas URL node fetch) ─────────────────────────────────────────────
  URL_TIMEOUT = 'URL_TIMEOUT',
  URL_UNREACHABLE = 'URL_UNREACHABLE',
  HOST_UNRESOLVABLE = 'HOST_UNRESOLVABLE',
  HOST_PRIVATE_NETWORK = 'HOST_PRIVATE_NETWORK',

  // ── Generic (#106) — used as filter fallback and for cross-domain errors ────
  /** Generic 404 — use domain-specific codes (CANVAS_NOT_FOUND etc.) when available */
  NOT_FOUND = 'NOT_FOUND',
  /** Generic 403 — use domain-specific codes when available */
  ACCESS_DENIED = 'ACCESS_DENIED',
  /** Generic 409 Conflict */
  CONFLICT = 'CONFLICT',

  // ── General ─────────────────────────────────────────────────────────────────
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
}
