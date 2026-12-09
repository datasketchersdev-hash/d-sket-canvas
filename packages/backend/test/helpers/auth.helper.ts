import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import * as jwt from 'jsonwebtoken';
import { Repository } from 'typeorm';
import { User, AuthProvider } from '../../src/entities/user.entity';
import { RefreshToken } from '../../src/entities/refresh-token.entity';

/**
 * Auth Test Helpers
 *
 * Utility functions for authentication-related testing scenarios.
 * Provides helpers for token generation, user authentication, and session management.
 */

// Configuration
const API_PREFIX = '/api/v1';
const DEFAULT_JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing';
const DEFAULT_JWT_EXPIRES_IN = '1h';
const DEFAULT_REFRESH_EXPIRES_IN = '7d';

/**
 * Interface for authenticated user response
 */
export interface AuthenticatedUser {
  user: {
    id: string;
    email: string;
    name: string;
    avatar?: string;
  };
  accessToken: string;
  refreshToken: string;
}

/**
 * Interface for token payload
 */
export interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  iat?: number;
  exp?: number;
}

/**
 * Options for token generation
 */
export interface TokenGenerationOptions {
  expiresIn?: string | number;
  secret?: string;
  additionalPayload?: Record<string, unknown>;
}

/**
 * Login as a user and get authentication tokens
 *
 * @param app - NestJS application instance
 * @param email - User email
 * @param password - User password (default: 'TestPassword123!')
 * @returns Authentication tokens and user data
 *
 * @example
 * ```typescript
 * const auth = await loginAsUser(app, 'test@example.com');
 * // Use auth.accessToken for authenticated requests
 * ```
 */
export async function loginAsUser(
  app: INestApplication,
  email: string,
  password: string = 'TestPassword123!',
): Promise<AuthenticatedUser> {
  const response = await request(app.getHttpServer())
    .post(`${API_PREFIX}/auth/login`)
    .send({ email, password });

  if (response.status !== 200) {
    throw new Error(`Login failed: ${response.body.message || 'Unknown error'}`);
  }

  return {
    user: response.body.user,
    accessToken: response.body.accessToken,
    refreshToken: response.body.refreshToken,
  };
}

/**
 * Create an authenticated supertest agent
 * All subsequent requests will include the auth token
 *
 * @param app - NestJS application instance
 * @param token - Access token to use for authentication
 * @returns Supertest agent with authorization header
 *
 * @example
 * ```typescript
 * const agent = createAuthenticatedAgent(app, accessToken);
 * await agent.get('/api/v1/canvas').expect(200);
 * ```
 */
export function createAuthenticatedAgent(app: INestApplication, token: string): request.Agent {
  const agent = request.agent(app.getHttpServer());

  // Intercept requests to add auth header
  const originalGet = agent.get.bind(agent);
  const originalPost = agent.post.bind(agent);
  const originalPut = agent.put.bind(agent);
  const originalPatch = agent.patch.bind(agent);
  const originalDelete = agent.delete.bind(agent);

  agent.get = (url: string) => originalGet(url).set('Authorization', `Bearer ${token}`);
  agent.post = (url: string) => originalPost(url).set('Authorization', `Bearer ${token}`);
  agent.put = (url: string) => originalPut(url).set('Authorization', `Bearer ${token}`);
  agent.patch = (url: string) => originalPatch(url).set('Authorization', `Bearer ${token}`);
  agent.delete = (url: string) => originalDelete(url).set('Authorization', `Bearer ${token}`);

  return agent;
}

/**
 * Generate a test JWT token for a given user
 *
 * @param userId - User ID to include in token
 * @param options - Token generation options
 * @returns JWT token string
 *
 * @example
 * ```typescript
 * const token = generateTestToken('user-123', { expiresIn: '2h' });
 * ```
 */
export function generateTestToken(userId: string, options: TokenGenerationOptions = {}): string {
  const {
    expiresIn = DEFAULT_JWT_EXPIRES_IN,
    secret = DEFAULT_JWT_SECRET,
    additionalPayload = {},
  } = options;

  const payload: TokenPayload = {
    sub: userId,
    email: `user-${userId}@test.com`,
    name: `Test User ${userId}`,
    ...additionalPayload,
  };

  return jwt.sign(payload, secret, { expiresIn });
}

/**
 * Generate a refresh token for testing
 *
 * @param userId - User ID
 * @param options - Token generation options
 * @returns Refresh token string
 */
export function generateRefreshToken(userId: string, options: TokenGenerationOptions = {}): string {
  const { expiresIn = DEFAULT_REFRESH_EXPIRES_IN, secret = DEFAULT_JWT_SECRET } = options;

  const payload = {
    sub: userId,
    type: 'refresh',
  };

  return jwt.sign(payload, secret, { expiresIn });
}

/**
 * Generate an expired JWT token for testing expiration handling
 *
 * @param userId - User ID
 * @param expiredAgo - How long ago the token expired (default: 1 hour)
 * @returns Expired JWT token
 */
export function generateExpiredToken(userId: string, expiredAgo: string = '1h'): string {
  return generateTestToken(userId, { expiresIn: `-${expiredAgo}` });
}

/**
 * Generate an invalid/malformed token for testing validation
 *
 * @param type - Type of invalid token to generate
 * @returns Invalid token string
 */
export function generateInvalidToken(
  type: 'malformed' | 'wrongSignature' | 'missing' | 'empty' = 'malformed',
): string {
  switch (type) {
    case 'malformed':
      return 'not.a.valid.jwt.token';
    case 'wrongSignature':
      return jwt.sign({ sub: 'user-123' }, 'wrong-secret', { expiresIn: '1h' });
    case 'missing':
      return '';
    case 'empty':
      return 'Bearer ';
    default:
      return 'invalid-token';
  }
}

/**
 * Verify a JWT token and return its payload
 *
 * @param token - JWT token to verify
 * @param secret - Secret key for verification
 * @returns Decoded token payload or null if invalid
 */
export function verifyToken(
  token: string,
  secret: string = DEFAULT_JWT_SECRET,
): TokenPayload | null {
  try {
    return jwt.verify(token, secret) as TokenPayload;
  } catch {
    return null;
  }
}

/**
 * Extract token from Authorization header
 *
 * @param header - Authorization header value
 * @returns Token string or null
 */
export function extractTokenFromHeader(header: string | undefined): string | null {
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  return header.slice(7);
}

/**
 * Create a test user directly in the database
 *
 * @param userRepository - TypeORM user repository
 * @param userData - Partial user data to override defaults
 * @returns Created user entity
 */
export async function createTestUserInDb(
  userRepository: Repository<User>,
  userData: Partial<User> = {},
): Promise<User> {
  const bcrypt = await import('bcrypt');
  const passwordHash = await bcrypt.hash('TestPassword123!', 12);

  const email = userData.email ?? `test-${Date.now()}@example.com`;
  const existing = await userRepository.findOne({ where: { email } });
  if (existing) {
    return existing;
  }

  const user = userRepository.create({
    email,
    name: userData.name ?? 'Test User',
    provider: userData.provider ?? AuthProvider.LOCAL,
    passwordHash: userData.passwordHash ?? passwordHash,
    emailVerified: userData.emailVerified ?? true,
    credits: userData.credits ?? 100,
    preferences: userData.preferences ?? {},
    ...userData,
  });

  return userRepository.save(user);
}

/**
 * Register a new user via API and return authentication data
 *
 * @param app - NestJS application instance
 * @param userData - User registration data
 * @returns Authentication data including tokens
 */
export async function registerUser(
  app: INestApplication,
  userData: {
    email?: string;
    password?: string;
    name?: string;
  } = {},
): Promise<AuthenticatedUser> {
  const data = {
    email: userData.email ?? `test-${Date.now()}@example.com`,
    password: userData.password ?? 'TestPassword123!',
    name: userData.name ?? 'Test User',
  };

  const response = await request(app.getHttpServer())
    .post(`${API_PREFIX}/auth/register`)
    .send(data);

  if (response.status !== 201) {
    throw new Error(`Registration failed: ${response.body.message || 'Unknown error'}`);
  }

  // If registration returns tokens directly
  if (response.body.accessToken) {
    return {
      user: response.body.user,
      accessToken: response.body.accessToken,
      refreshToken: response.body.refreshToken,
    };
  }

  // If registration requires login afterward
  return loginAsUser(app, data.email, data.password);
}

/**
 * Logout a user and invalidate their tokens
 *
 * @param app - NestJS application instance
 * @param accessToken - Current access token
 * @returns Logout response
 */
export async function logoutUser(
  app: INestApplication,
  accessToken: string,
): Promise<request.Response> {
  return request(app.getHttpServer())
    .post(`${API_PREFIX}/auth/logout`)
    .set('Authorization', `Bearer ${accessToken}`);
}

/**
 * Refresh authentication tokens
 *
 * @param app - NestJS application instance
 * @param refreshToken - Current refresh token
 * @returns New authentication tokens
 */
export async function refreshTokens(
  app: INestApplication,
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await request(app.getHttpServer())
    .post(`${API_PREFIX}/auth/refresh`)
    .send({ refreshToken });

  if (response.status !== 200) {
    throw new Error(`Token refresh failed: ${response.body.message || 'Unknown error'}`);
  }

  return {
    accessToken: response.body.accessToken,
    refreshToken: response.body.refreshToken,
  };
}

/**
 * Get current user profile
 *
 * @param app - NestJS application instance
 * @param accessToken - Access token
 * @returns User profile data
 */
export async function getCurrentUser(app: INestApplication, accessToken: string): Promise<any> {
  const response = await request(app.getHttpServer())
    .get(`${API_PREFIX}/auth/me`)
    .set('Authorization', `Bearer ${accessToken}`);

  if (response.status !== 200) {
    throw new Error(`Get profile failed: ${response.body.message || 'Unknown error'}`);
  }

  return response.body;
}

/**
 * Create multiple test users and return their auth data
 *
 * @param app - NestJS application instance
 * @param count - Number of users to create
 * @returns Array of authenticated users
 */
export async function createMultipleAuthUsers(
  app: INestApplication,
  count: number,
): Promise<AuthenticatedUser[]> {
  const users: AuthenticatedUser[] = [];

  for (let i = 0; i < count; i++) {
    const user = await registerUser(app, {
      email: `test-user-${i}-${Date.now()}@example.com`,
      name: `Test User ${i}`,
    });
    users.push(user);
  }

  return users;
}

/**
 * Assert that a token is valid and unexpired
 *
 * @param token - JWT token to verify
 * @param secret - Secret key
 */
export function assertTokenValid(token: string, secret: string = DEFAULT_JWT_SECRET): void {
  const payload = verifyToken(token, secret);
  expect(payload).not.toBeNull();
  expect(payload?.sub).toBeDefined();
  expect(payload?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
}

/**
 * Assert that a token is expired
 *
 * @param token - JWT token to verify
 */
export function assertTokenExpired(token: string): void {
  const payload = verifyToken(token);
  expect(payload).toBeNull();
}

/**
 * Wait for token expiration (use with short-lived test tokens)
 *
 * @param expiresIn - Time until expiration in milliseconds
 */
export async function waitForTokenExpiration(expiresIn: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, expiresIn + 100));
}

/**
 * Cleanup auth-related test data
 *
 * @param userRepository - User repository
 * @param refreshTokenRepository - Refresh token repository
 * @param testUserIds - Array of test user IDs to clean up
 */
export async function cleanupAuthTestData(
  userRepository: Repository<User>,
  refreshTokenRepository?: Repository<RefreshToken>,
  testUserIds?: string[],
): Promise<void> {
  if (testUserIds && testUserIds.length > 0) {
    // Clean up refresh tokens first (foreign key constraint)
    if (refreshTokenRepository) {
      for (const userId of testUserIds) {
        await refreshTokenRepository.delete({ userId });
      }
    }

    // Clean up users
    for (const userId of testUserIds) {
      await userRepository.delete({ id: userId });
    }
  }
}

/**
 * Simulate locked account scenario
 *
 * @param userRepository - User repository
 * @param userId - User ID to lock
 */
export async function simulateLockedAccount(
  userRepository: Repository<User>,
  userId: string,
): Promise<void> {
  // This would update the user's locked status or failed login count
  // Implementation depends on your actual user entity structure
  // await userRepository.update(userId, { isLocked: true, lockedUntil: new Date(Date.now() + 3600000) });
}

/**
 * Generate password reset token
 *
 * @param email - User email
 * @param expiresIn - Token expiration time
 * @returns Reset token string
 */
export function generatePasswordResetToken(email: string, expiresIn: string = '1h'): string {
  return jwt.sign({ email, type: 'password-reset' }, DEFAULT_JWT_SECRET, { expiresIn });
}

/**
 * Make authenticated request helper
 *
 * @param app - NestJS application instance
 * @param method - HTTP method
 * @param url - Request URL
 * @param token - Access token
 * @param body - Optional request body
 * @returns Supertest request
 */
export function authenticatedRequest(
  app: INestApplication,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  url: string,
  token: string,
  body?: Record<string, unknown>,
): request.Test {
  const req = request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${token}`);

  if (body && ['post', 'put', 'patch'].includes(method)) {
    return req.send(body);
  }

  return req;
}
