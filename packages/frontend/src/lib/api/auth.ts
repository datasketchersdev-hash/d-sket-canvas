/**
 * Authentication API
 * API functions for authentication operations
 */

import {
  api,
  setAccessToken,
  setRefreshToken,
  clearTokens,
  getAccessToken,
  getRefreshToken,
} from './client';
import type {
  User,
  LoginCredentials,
  RegisterCredentials,
  AuthResponse,
  OAuthProvider,
} from '@/types';

import { API_BASE_URL } from './constants';

export interface AuthCapabilities {
  googleEnabled: boolean;
  emailLoginEnabled: boolean;
  emailSignupEnabled: boolean;
}

export function getAuthCapabilities(signal?: AbortSignal): Promise<AuthCapabilities> {
  return api.get<AuthCapabilities>('/auth/capabilities', { skipAuth: true, signal });
}

export interface PendingGoogleAuth {
  mode: 'signup' | 'link';
  termsVersion: string;
}

export function getPendingGoogleAuth(attempt: string, signal?: AbortSignal): Promise<PendingGoogleAuth> {
  return api.get<PendingGoogleAuth>(`/auth/google/pending?attempt=${encodeURIComponent(attempt)}`, {
    skipAuth: true,
    signal,
  });
}

export async function completeGoogleAuth(
  attempt: string,
  proof: { termsVersion: string } | { password: string },
): Promise<AuthResponse & { createdAccount: boolean }> {
  const response = await api.post<AuthResponse & { createdAccount: boolean }>(
    '/auth/google/complete', { attempt, ...proof }, { skipAuth: true },
  );
  setAccessToken(response.accessToken);
  if (response.refreshToken) setRefreshToken(response.refreshToken);
  return response;
}

/**
 * Login with email and password
 */
export async function login(credentials: LoginCredentials): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/login', credentials, {
    skipAuth: true,
  });

  // Store tokens
  setAccessToken(response.accessToken);
  if (response.refreshToken) {
    setRefreshToken(response.refreshToken);
  }

  return response;
}

/**
 * Register a new user
 */
export async function register(
  credentials: RegisterCredentials
): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/register', credentials, {
    skipAuth: true,
  });

  // Store tokens
  setAccessToken(response.accessToken);
  if (response.refreshToken) {
    setRefreshToken(response.refreshToken);
  }

  return response;
}

/**
 * Logout current user
 */
export async function logout(): Promise<void> {
  const refreshToken = getRefreshToken();

  try {
    if (getAccessToken() || refreshToken) {
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {}, { skipRefresh: true });
    }
  } catch {
    // Ignore errors on logout - clear tokens anyway
  } finally {
    clearTokens();
  }
}

/**
 * Refresh access token
 */
export async function refreshToken(): Promise<{ accessToken: string; refreshToken?: string }> {
  const currentRefreshToken = getRefreshToken();

  if (!currentRefreshToken) {
    throw new Error('No refresh token available');
  }

  const response = await api.post<{ accessToken: string; refreshToken?: string }>(
    '/auth/refresh',
    { refreshToken: currentRefreshToken },
    { skipAuth: true, skipRefresh: true }
  );

  // Store new tokens
  setAccessToken(response.accessToken);
  if (response.refreshToken) {
    setRefreshToken(response.refreshToken);
  }

  return response;
}

/**
 * Get current user info
 * Backend returns UserInfoDto directly (not wrapped)
 */
export async function getMe(): Promise<User> {
  return api.get<User>('/auth/me');
}

/**
 * #959: Extract tokens from httpOnly cookies via backend.
 * Called after server-side OAuth redirect (success=true).
 * Backend clears the httpOnly cookies after returning tokens.
 */
export async function extractOAuthTokens(): Promise<AuthResponse> {
  const response = await api.get<AuthResponse>('/auth/tokens', { skipAuth: true });

  setAccessToken(response.accessToken);
  if (response.refreshToken) {
    setRefreshToken(response.refreshToken);
  }

  return response;
}

/**
 * Get OAuth authorization URL
 */
export function getOAuthUrl(provider: OAuthProvider): string {
  if (provider === 'google') return `${API_BASE_URL}/auth/google`;
  const redirectUri = encodeURIComponent(
    `${window.location.origin}/auth/callback/${provider}`
  );
  const state = generateOAuthState();

  // Store state for CSRF protection
  sessionStorage.setItem('oauth_state', state);

  return `${API_BASE_URL}/auth/${provider}?redirect_uri=${redirectUri}&state=${state}`;
}

/**
 * Handle OAuth callback
 */
export async function handleOAuthCallback(
  provider: OAuthProvider,
  code: string,
  state: string
): Promise<AuthResponse> {
  // Verify state for CSRF protection
  const storedState = sessionStorage.getItem('oauth_state');
  if (state !== storedState) {
    throw new Error('Invalid OAuth state - possible CSRF attack');
  }

  // Clear stored state
  sessionStorage.removeItem('oauth_state');

  const redirectUri = `${window.location.origin}/auth/callback/${provider}`;

  const response = await api.post<AuthResponse>(
    `/auth/${provider}/callback`,
    { code, redirectUri },
    { skipAuth: true }
  );

  // Store tokens
  setAccessToken(response.accessToken);
  if (response.refreshToken) {
    setRefreshToken(response.refreshToken);
  }

  return response;
}

/**
 * Generate a random state for OAuth CSRF protection
 */
function generateOAuthState(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Request password reset
 */
export async function requestPasswordReset(email: string): Promise<void> {
  await api.post('/auth/forgot-password', { email }, { skipAuth: true });
}

/**
 * Reset password with token
 */
export async function resetPassword(
  token: string,
  newPassword: string
): Promise<void> {
  await api.post('/auth/reset-password', { token, newPassword }, { skipAuth: true });
}

/**
 * Verify email with token
 */
export async function verifyEmail(token: string): Promise<void> {
  await api.post('/auth/verify-email', { token }, { skipAuth: true });
}

/**
 * Resend verification email
 */
export async function resendVerificationEmail(): Promise<void> {
  await api.post('/auth/resend-verification');
}

/**
 * Update user profile
 */
export async function updateProfile(
  data: Partial<Pick<User, 'name' | 'avatar'>>
): Promise<User> {
  const response = await api.patch<{ user: User }>('/auth/profile', data);
  return response.user;
}

/**
 * Change password
 */
export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await api.post('/auth/change-password', { currentPassword, newPassword });
}

// ============================================
// Two-Factor Authentication API
// ============================================

export interface TotpSetupResponse {
  secret: string;
  qrCodeDataUrl: string;
}

export async function getTwoFactorStatus(): Promise<{ enabled: boolean }> {
  return api.get<{ enabled: boolean }>('/auth/2fa/status');
}

export async function setupTwoFactor(): Promise<TotpSetupResponse> {
  return api.post<TotpSetupResponse>('/auth/2fa/setup');
}

export async function verifyTwoFactorCode(code: string): Promise<void> {
  await api.post('/auth/2fa/verify', { code });
}

export async function disableTwoFactor(): Promise<void> {
  await api.post('/auth/2fa/disable');
}
