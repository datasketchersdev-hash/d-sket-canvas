/**
 * API Client
 * Centralized HTTP client for API requests with authentication handling
 */

import Cookies from 'js-cookie';

import { API_BASE_URL } from './constants';

/**
 * Token storage keys
 */
const TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';

function getLocalToken(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setLocalToken(key: string, token: string): void {
  try {
    window.localStorage.setItem(key, token);
  } catch {
    // Cookies remain the primary storage path when localStorage is unavailable.
  }
}

function removeLocalToken(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage failures during cleanup.
  }
}

/**
 * Get stored access token
 */
export function getAccessToken(): string | null {
  return Cookies.get(TOKEN_KEY) || getLocalToken(TOKEN_KEY);
}

/**
 * Set access token
 */
export function setAccessToken(token: string, expiresInSeconds?: number): void {
  const expires = expiresInSeconds
    ? new Date(Date.now() + expiresInSeconds * 1000)
    : undefined;
  Cookies.set(TOKEN_KEY, token, {
    expires,
    secure: window.location.protocol === 'https:',
    sameSite: 'lax',
  });
  setLocalToken(TOKEN_KEY, token);
}

/**
 * Get stored refresh token
 */
export function getRefreshToken(): string | null {
  return Cookies.get(REFRESH_TOKEN_KEY) || getLocalToken(REFRESH_TOKEN_KEY);
}

/**
 * Set refresh token
 */
export function setRefreshToken(token: string): void {
  Cookies.set(REFRESH_TOKEN_KEY, token, {
    expires: 30, // 30 days
    secure: window.location.protocol === 'https:',
    sameSite: 'lax',
  });
  setLocalToken(REFRESH_TOKEN_KEY, token);
}

/**
 * Clear all auth tokens
 */
export function clearTokens(): void {
  Cookies.remove(TOKEN_KEY);
  Cookies.remove(REFRESH_TOKEN_KEY);
  removeLocalToken(TOKEN_KEY);
  removeLocalToken(REFRESH_TOKEN_KEY);
}

/**
 * API Error class
 */
export class ApiError extends Error {
  public status: number;
  public code?: string;
  public details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Default request timeout in milliseconds
 */
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Request options
 */
interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefresh?: boolean;
  /** Request timeout in ms (default: 30000). Pass 0 to disable. */
  timeout?: number;
}

/**
 * Token refresh state management
 */
let isRefreshing = false;
let refreshPromise: Promise<string> | null = null;
let refreshSubscribers: Array<{
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}> = [];

/**
 * Token refresh timeout in milliseconds
 */
const REFRESH_TIMEOUT = 10000; // 10 seconds

/**
 * Subscribe to token refresh with timeout protection
 */
function subscribeTokenRefresh(): Promise<string> {
  return new Promise((resolve, reject) => {
    // Add timeout to prevent infinite waiting
    const timeoutId = setTimeout(() => {
      const index = refreshSubscribers.findIndex((s) => s.resolve === resolve);
      if (index !== -1) {
        refreshSubscribers.splice(index, 1);
      }
      reject(new ApiError('Token refresh timeout', 408, 'REFRESH_TIMEOUT'));
    }, REFRESH_TIMEOUT);

    refreshSubscribers.push({
      resolve: (token: string) => {
        clearTimeout(timeoutId);
        resolve(token);
      },
      reject: (error: Error) => {
        clearTimeout(timeoutId);
        reject(error);
      },
    });
  });
}

/**
 * Notify subscribers with new token
 */
function onRefreshed(token: string): void {
  refreshSubscribers.forEach(({ resolve }) => resolve(token));
  refreshSubscribers = [];
}

/**
 * Notify subscribers of refresh failure
 */
function onRefreshFailed(error: Error): void {
  refreshSubscribers.forEach(({ reject }) => reject(error));
  refreshSubscribers = [];
}

/**
 * Refresh the access token
 */
async function refreshAccessToken(): Promise<string> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    throw new ApiError('No refresh token available', 401, 'NO_REFRESH_TOKEN');
  }

  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    clearTokens();
    throw new ApiError('Token refresh failed', 401, 'TOKEN_REFRESH_FAILED');
  }

  const data = await response.json();
  const { accessToken, refreshToken: newRefreshToken, expiresIn } = data;

  setAccessToken(accessToken, expiresIn);
  if (newRefreshToken) {
    setRefreshToken(newRefreshToken);
  }

  return accessToken;
}

/**
 * Make an API request
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const { skipAuth = false, skipRefresh = false, timeout = DEFAULT_TIMEOUT_MS, ...fetchOptions } = options;

  // Build URL
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  // Build headers
  const headers = new Headers(fetchOptions.headers);

  if (!headers.has('Content-Type') && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Add auth header if not skipped
  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // #813/#814: Merge caller signal with timeout AbortController
  const timeoutController = new AbortController();
  const callerSignal = fetchOptions.signal;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  if (timeout > 0) {
    timeoutId = setTimeout(() => timeoutController.abort(), timeout);
  }

  // If caller provided a signal, abort timeout controller when it fires
  if (callerSignal) {
    callerSignal.addEventListener('abort', () => timeoutController.abort(), { once: true });
  }

  let response: Response;
  try {
    // Make request
    response = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    if (timeoutController.signal.aborted && !callerSignal?.aborted) {
      throw new ApiError('Request timeout', 408, 'REQUEST_TIMEOUT');
    }
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  // Handle 401 - Token expired
  if (response.status === 401 && !skipAuth && !skipRefresh) {
    if (!isRefreshing) {
      isRefreshing = true;

      // Create a shared refresh promise to prevent race conditions
      refreshPromise = (async () => {
        try {
          const newToken = await refreshAccessToken();
          onRefreshed(newToken);
          return newToken;
        } catch (error) {
          onRefreshFailed(error instanceof Error ? error : new Error('Unknown error'));
          throw error;
        } finally {
          isRefreshing = false;
          refreshPromise = null;
          // #701: belt-and-suspenders — clear any remaining subscribers in case of
          // network errors or unexpected onRefreshFailed failures
          refreshSubscribers = [];
        }
      })();

      const newToken = await refreshPromise;

      // Retry original request with new token
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryResponse = await fetch(url, {
        ...fetchOptions,
        headers,
      });

      if (!retryResponse.ok) {
        const errorData = await retryResponse.json().catch(() => ({}));
        throw new ApiError(
          errorData.message || 'Request failed',
          retryResponse.status,
          errorData.code,
          errorData.details
        );
      }

      // #815: Use same Content-Type-aware parsing as main path
      const retryContentType = retryResponse.headers.get('Content-Type');
      if (retryContentType?.includes('application/json')) return retryResponse.json();
      if (retryResponse.status === 204) return undefined as T;
      const retryText = await retryResponse.text();
      try { return JSON.parse(retryText) as T; } catch { return retryText as T; }
    } else {
      // Wait for token refresh with timeout protection
      const newToken = await subscribeTokenRefresh();

      // Retry request with new token
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryResponse = await fetch(url, {
        ...fetchOptions,
        headers,
      });

      if (!retryResponse.ok) {
        const errorData = await retryResponse.json().catch(() => ({}));
        throw new ApiError(
          errorData.message || 'Request failed',
          retryResponse.status,
          errorData.code,
          errorData.details
        );
      }

      const retryContentType = retryResponse.headers.get('Content-Type');
      if (retryContentType?.includes('application/json')) return retryResponse.json();
      if (retryResponse.status === 204) return undefined as T;
      const retryText = await retryResponse.text();
      try { return JSON.parse(retryText) as T; } catch { return retryText as T; }
    }
  }

  // Handle other errors
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new ApiError(
      errorData.message || `Request failed with status ${response.status}`,
      response.status,
      errorData.code,
      errorData.details
    );
  }

  // #815: Handle response based on Content-Type instead of blindly returning {}
  const contentType = response.headers.get('Content-Type');
  if (contentType?.includes('application/json')) {
    return response.json();
  }

  // For text responses (e.g. plain text, HTML), return the text
  if (contentType?.includes('text/')) {
    return response.text() as Promise<T>;
  }

  // For blob-like responses (images, files), return the blob
  if (contentType && !contentType.includes('application/json') && !contentType.includes('text/')) {
    return response.blob() as Promise<T>;
  }

  // No Content-Type or empty body (e.g. 204 No Content) — return null instead of
  // undefined so React Query (v5) doesn't throw "data cannot be undefined" for
  // endpoints that legitimately have no resource (e.g. free user without subscription).
  if (response.status === 204 || response.headers.get('Content-Length') === '0') {
    return null as T;
  }

  // Fallback: try JSON, fall back to text
  const text = await response.text();
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

/**
 * Convenience methods
 */
export const api = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    }),

  put: <T>(endpoint: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    }),

  patch: <T>(endpoint: string, data?: unknown, options?: RequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    }),

  delete: <T>(endpoint: string, options?: RequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: 'DELETE' }),
};

export default api;
