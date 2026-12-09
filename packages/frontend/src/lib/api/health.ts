/**
 * Backend health check for auth bootstrap.
 * Lightweight liveness check so we can fail fast when backend is unreachable.
 */

import { api } from './client';

/**
 * Timeout for health check (ms). Short so we don't block auth init for long.
 */
const HEALTH_CHECK_TIMEOUT_MS = 3000;

/**
 * Check if backend is reachable via liveness endpoint.
 * Does not require auth. Use before calling /auth/me when we have a token.
 *
 * @returns true if backend responded with 2xx, false or throw on failure
 */
export async function checkBackendHealth(): Promise<boolean> {
  // #845: raw fetch → api.get(skipAuth) 전환
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);

  try {
    await api.get('/health/live', { skipAuth: true, signal: controller.signal });
    clearTimeout(timeoutId);
    return true;
  } catch {
    clearTimeout(timeoutId);
    return false;
  }
}
