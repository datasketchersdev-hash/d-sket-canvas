/**
 * API Constants — single source of truth
 *
 * All API modules must import from here instead of re-declaring API_BASE_URL.
 * DEBT-001: 5개 파일에 분산된 API_BASE_URL 선언 중앙화 (2026-03-01)
 */

/**
 * Base URL for all API requests.
 * Falls back to '/api/v1' for same-origin requests (Vite proxy / k8s ingress).
 *
 * @example 'https://<target-origin>/api/v1'  (production-built deployment)
 * @example '/api/v1'                         (local dev via proxy)
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';
