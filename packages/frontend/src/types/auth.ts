/**
 * Authentication Types
 */

/**
 * User information
 */
export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  provider?: 'local' | 'google' | 'github';
  emailVerified?: boolean;
  plan?: 'free' | 'pro' | 'team' | 'enterprise';
  createdAt: string;
  updatedAt?: string;
}

/**
 * Login credentials
 */
export interface LoginCredentials {
  email: string;
  password: string;
}

/**
 * Register credentials
 */
export interface RegisterCredentials {
  email: string;
  password: string;
  name: string;
}

/**
 * Auth tokens
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

/**
 * Auth response from API
 */
export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

/**
 * OAuth provider type
 */
export type OAuthProvider = 'google' | 'github';

/**
 * OAuth callback params
 */
export interface OAuthCallbackParams {
  code?: string;
  state?: string;
  error?: string;
  error_description?: string;
}

/**
 * Password strength level
 */
export type PasswordStrength = 'weak' | 'fair' | 'good' | 'strong';

/**
 * Password strength result
 */
export interface PasswordStrengthResult {
  strength: PasswordStrength;
  score: number;
  feedback: string[];
}
