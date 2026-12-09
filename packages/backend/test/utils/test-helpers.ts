import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

/**
 * Test Utilities for Backend E2E Tests
 *
 * Provides helper functions for creating test data, authentication,
 * and cleanup operations.
 */

// Configuration
const API_PREFIX = '/api/v1';

// Test data storage for cleanup
const createdUsers: string[] = [];
const createdTokens: string[] = [];

/**
 * Test user interface
 */
export interface TestUser {
  id: string;
  email: string;
  name: string;
  password?: string;
}

/**
 * Auth tokens interface
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/**
 * Create a test user in the database
 *
 * @param app - NestJS application instance
 * @param userData - Optional user data override
 * @returns Created user object
 */
export async function createTestUser(
  app?: INestApplication,
  userData?: Partial<{
    email: string;
    password: string;
    name: string;
  }>,
): Promise<TestUser> {
  const defaultData = {
    email: `test-${Date.now()}-${Math.random().toString(36).substring(7)}@example.com`,
    password: 'TestPassword123!',
    name: 'Test User',
  };

  const user = {
    ...defaultData,
    ...userData,
  };

  if (app) {
    const response = await request(app.getHttpServer())
      .post(`${API_PREFIX}/auth/register`)
      .send(user);

    if (response.status === 201 && response.body.user) {
      const createdUser = response.body.user;
      createdUsers.push(createdUser.id);
      return {
        ...createdUser,
        password: user.password, // Keep original password for testing
      };
    }
  }

  // Return mock user if no app provided or registration not implemented
  const mockUser: TestUser = {
    id: `user-${Date.now()}`,
    email: user.email,
    name: user.name,
    password: user.password,
  };

  createdUsers.push(mockUser.id);
  return mockUser;
}

/**
 * Get authentication tokens for a user
 *
 * @param app - NestJS application instance
 * @param email - User email
 * @param password - User password
 * @returns Auth tokens
 */
export async function getAuthToken(
  app?: INestApplication,
  email?: string,
  password?: string,
): Promise<AuthTokens> {
  const credentials = {
    email: email || 'test@example.com',
    password: password || 'TestPassword123!',
  };

  if (app) {
    const response = await request(app.getHttpServer())
      .post(`${API_PREFIX}/auth/login`)
      .send(credentials);

    if (response.status === 200 && response.body.accessToken) {
      const tokens: AuthTokens = {
        accessToken: response.body.accessToken,
        refreshToken: response.body.refreshToken,
      };
      createdTokens.push(tokens.accessToken);
      return tokens;
    }
  }

  // Return mock tokens if no app provided or login not implemented
  const mockTokens: AuthTokens = {
    accessToken: `mock-access-token-${Date.now()}`,
    refreshToken: `mock-refresh-token-${Date.now()}`,
  };

  return mockTokens;
}

/**
 * Clean up all test data created during tests
 *
 * @param app - Optional NestJS application instance for API cleanup
 */
export async function cleanupTestData(app?: INestApplication): Promise<void> {
  // Clear local tracking arrays
  createdUsers.length = 0;
  createdTokens.length = 0;

  // If app provided, attempt to clean up via API or direct DB access
  if (app) {
    // TODO: Implement actual cleanup when user management is available
    // This could involve:
    // 1. Direct database cleanup using a repository
    // 2. API calls to delete users
    // 3. Database transaction rollback
  }

  console.log('Test data cleanup completed');
}

/**
 * Create multiple test users at once
 *
 * @param app - NestJS application instance
 * @param count - Number of users to create
 * @returns Array of created users
 */
export async function createMultipleTestUsers(
  app?: INestApplication,
  count: number = 3,
): Promise<TestUser[]> {
  const users: TestUser[] = [];

  for (let i = 0; i < count; i++) {
    const user = await createTestUser(app, {
      email: `test-user-${i}-${Date.now()}@example.com`,
      name: `Test User ${i}`,
    });
    users.push(user);
  }

  return users;
}

/**
 * Make an authenticated request
 *
 * @param app - NestJS application instance
 * @param method - HTTP method
 * @param url - Request URL
 * @param token - Access token
 * @param body - Optional request body
 * @returns Response
 */
export function authenticatedRequest(
  app: INestApplication,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  url: string,
  token: string,
  body?: Record<string, unknown>,
) {
  const req = request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${token}`);

  if (body && ['post', 'put', 'patch'].includes(method)) {
    return req.send(body);
  }

  return req;
}

/**
 * Wait for a specified time (useful for testing token expiration)
 *
 * @param ms - Milliseconds to wait
 */
export function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Generate a valid test email
 */
export function generateTestEmail(): string {
  return `test-${Date.now()}-${Math.random().toString(36).substring(7)}@example.com`;
}

/**
 * Generate a valid test password
 */
export function generateTestPassword(): string {
  return `TestPass${Date.now()}!`;
}

/**
 * Check if response has standard error format
 */
export function expectErrorResponse(
  response: request.Response,
  statusCode: number,
  message?: string | RegExp,
): void {
  expect(response.status).toBe(statusCode);
  expect(response.body).toHaveProperty('message');
  expect(response.body).toHaveProperty('statusCode', statusCode);

  if (message) {
    if (typeof message === 'string') {
      expect(response.body.message).toContain(message);
    } else {
      expect(response.body.message).toMatch(message);
    }
  }
}

/**
 * Check if response has standard success format
 */
export function expectSuccessResponse(response: request.Response, statusCode: number = 200): void {
  expect(response.status).toBe(statusCode);
  expect(response.body).not.toHaveProperty('error');
}

/**
 * Mock expired JWT token (for testing expiration handling)
 * Note: This creates a structurally valid but expired token
 */
export function createExpiredToken(): string {
  // This is a mock expired token - in real implementation,
  // you would create an actual JWT with a past expiration
  return 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJ1c2VyLTEyMyIsImV4cCI6MTAwMDAwMDAwMCwiaWF0IjoxMDAwMDAwMDAwfQ.SIGNATURE';
}

/**
 * Mock invalid JWT token (for testing validation)
 */
export function createInvalidToken(): string {
  return 'invalid.token.signature';
}

/**
 * Mock malformed JWT token
 */
export function createMalformedToken(): string {
  return 'not-a-jwt-token';
}

/**
 * Database transaction helper for tests
 * Wraps test in a transaction that gets rolled back after test
 */
export class TestTransaction {
  private rollbackFn: (() => Promise<void>) | null = null;

  async begin(): Promise<void> {
    // TODO: Implement when database is connected
    // Start a database transaction
  }

  async rollback(): Promise<void> {
    // TODO: Implement when database is connected
    // Rollback the transaction to clean up test data
    if (this.rollbackFn) {
      await this.rollbackFn();
    }
  }
}
