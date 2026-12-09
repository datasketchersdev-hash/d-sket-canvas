import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

/**
 * Request Test Helpers
 *
 * Utility functions for making HTTP requests in tests and validating responses.
 * Provides consistent patterns for API testing across the application.
 */

// Configuration
const API_PREFIX = '/api/v1';

/**
 * Standard pagination response interface
 */
export interface PaginatedResponse<T = unknown> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

/**
 * Standard error response interface
 */
export interface ErrorResponse {
  statusCode: number;
  message: string | string[];
  error?: string;
  timestamp?: string;
  path?: string;
}

/**
 * Request options interface
 */
export interface RequestOptions {
  token?: string;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean>;
  timeout?: number;
}

/**
 * Make an authenticated request to the API
 *
 * @param app - NestJS application instance
 * @param method - HTTP method
 * @param path - API path (without prefix)
 * @param options - Request options
 * @param body - Request body (for POST/PUT/PATCH)
 * @returns Supertest request
 *
 * @example
 * ```typescript
 * const response = await authenticatedRequest(
 *   app,
 *   'get',
 *   '/canvas',
 *   { token: accessToken, query: { page: 1 } }
 * );
 * ```
 */
export function authenticatedRequest(
  app: INestApplication,
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  options: RequestOptions = {},
  body?: Record<string, unknown>,
): request.Test {
  const fullPath = path.startsWith('/api') ? path : `${API_PREFIX}${path}`;
  let req = request(app.getHttpServer())[method](fullPath);

  // Add authorization header
  if (options.token) {
    req = req.set('Authorization', `Bearer ${options.token}`);
  }

  // Add custom headers
  if (options.headers) {
    Object.entries(options.headers).forEach(([key, value]) => {
      req = req.set(key, value);
    });
  }

  // Add query parameters
  if (options.query) {
    req = req.query(options.query);
  }

  // Set timeout
  if (options.timeout) {
    req = req.timeout(options.timeout);
  }

  // Add body for POST/PUT/PATCH
  if (body && ['post', 'put', 'patch'].includes(method)) {
    req = req.send(body);
  }

  return req;
}

/**
 * Expect a paginated response structure
 *
 * @param response - Supertest response
 * @param options - Validation options
 *
 * @example
 * ```typescript
 * const response = await request(app.getHttpServer())
 *   .get('/api/v1/canvas')
 *   .expect(200);
 *
 * expectPaginatedResponse(response, { minItems: 1, maxItems: 10 });
 * ```
 */
export function expectPaginatedResponse(
  response: request.Response,
  options: {
    minItems?: number;
    maxItems?: number;
    page?: number;
    limit?: number;
  } = {},
): void {
  const body = response.body as PaginatedResponse;

  // Check structure
  expect(body).toHaveProperty('items');
  expect(body).toHaveProperty('meta');
  expect(Array.isArray(body.items)).toBe(true);

  // Check meta structure
  expect(body.meta).toHaveProperty('page');
  expect(body.meta).toHaveProperty('limit');
  expect(body.meta).toHaveProperty('total');
  expect(body.meta).toHaveProperty('totalPages');
  expect(typeof body.meta.page).toBe('number');
  expect(typeof body.meta.limit).toBe('number');
  expect(typeof body.meta.total).toBe('number');
  expect(typeof body.meta.totalPages).toBe('number');

  // Check optional constraints
  if (options.minItems !== undefined) {
    expect(body.items.length).toBeGreaterThanOrEqual(options.minItems);
  }

  if (options.maxItems !== undefined) {
    expect(body.items.length).toBeLessThanOrEqual(options.maxItems);
  }

  if (options.page !== undefined) {
    expect(body.meta.page).toBe(options.page);
  }

  if (options.limit !== undefined) {
    expect(body.meta.limit).toBe(options.limit);
  }

  // Check derived properties
  expect(body.meta.totalPages).toBe(Math.ceil(body.meta.total / body.meta.limit));
}

/**
 * Expect a standard error response structure
 *
 * @param response - Supertest response
 * @param statusCode - Expected HTTP status code
 * @param message - Expected error message (string or regex)
 *
 * @example
 * ```typescript
 * const response = await request(app.getHttpServer())
 *   .get('/api/v1/canvas/nonexistent')
 *   .expect(404);
 *
 * expectErrorResponse(response, 404, 'Canvas not found');
 * ```
 */
export function expectErrorResponse(
  response: request.Response,
  statusCode: number,
  message?: string | RegExp,
): void {
  expect(response.status).toBe(statusCode);
  expect(response.body).toHaveProperty('statusCode', statusCode);
  expect(response.body).toHaveProperty('message');

  if (message) {
    const bodyMessage = Array.isArray(response.body.message)
      ? response.body.message.join(' ')
      : response.body.message;

    if (typeof message === 'string') {
      expect(bodyMessage.toLowerCase()).toContain(message.toLowerCase());
    } else {
      expect(bodyMessage).toMatch(message);
    }
  }
}

/**
 * Expect a validation error response (400 Bad Request)
 *
 * @param response - Supertest response
 * @param fields - Expected validation error fields
 *
 * @example
 * ```typescript
 * const response = await request(app.getHttpServer())
 *   .post('/api/v1/canvas')
 *   .send({ name: '' })
 *   .expect(400);
 *
 * expectValidationError(response, ['name']);
 * ```
 */
export function expectValidationError(response: request.Response, fields?: string[]): void {
  expect(response.status).toBe(400);
  expect(response.body).toHaveProperty('statusCode', 400);
  expect(response.body).toHaveProperty('message');

  // Check that error messages mention the specified fields
  if (fields && fields.length > 0) {
    const messages = Array.isArray(response.body.message)
      ? response.body.message
      : [response.body.message];

    const allMessages = messages.join(' ').toLowerCase();

    fields.forEach(field => {
      expect(allMessages).toContain(field.toLowerCase());
    });
  }
}

/**
 * Expect successful response with specific status code
 *
 * @param response - Supertest response
 * @param statusCode - Expected status code (default: 200)
 * @param properties - Expected response body properties
 */
export function expectSuccessResponse(
  response: request.Response,
  statusCode: number = 200,
  properties?: string[],
): void {
  expect(response.status).toBe(statusCode);

  if (properties) {
    properties.forEach(prop => {
      expect(response.body).toHaveProperty(prop);
    });
  }
}

/**
 * Expect 401 Unauthorized response
 *
 * @param response - Supertest response
 */
export function expectUnauthorized(response: request.Response): void {
  expectErrorResponse(response, 401);
}

/**
 * Expect 403 Forbidden response
 *
 * @param response - Supertest response
 */
export function expectForbidden(response: request.Response): void {
  expectErrorResponse(response, 403);
}

/**
 * Expect 404 Not Found response
 *
 * @param response - Supertest response
 * @param resourceType - Optional resource type for message validation
 */
export function expectNotFound(response: request.Response, resourceType?: string): void {
  expectErrorResponse(response, 404, resourceType ? `${resourceType} not found` : undefined);
}

/**
 * Expect 409 Conflict response
 *
 * @param response - Supertest response
 */
export function expectConflict(response: request.Response): void {
  expectErrorResponse(response, 409);
}

/**
 * Expect 429 Rate Limited response
 *
 * @param response - Supertest response
 */
export function expectRateLimited(response: request.Response): void {
  expect(response.status).toBe(429);
  expect(response.headers).toHaveProperty('retry-after');
}

/**
 * Expect specific HTTP headers
 *
 * @param response - Supertest response
 * @param headers - Expected headers (key-value pairs or just keys)
 */
export function expectHeaders(
  response: request.Response,
  headers: Record<string, string> | string[],
): void {
  if (Array.isArray(headers)) {
    headers.forEach(header => {
      expect(response.headers).toHaveProperty(header.toLowerCase());
    });
  } else {
    Object.entries(headers).forEach(([key, value]) => {
      expect(response.headers[key.toLowerCase()]).toBe(value);
    });
  }
}

/**
 * Expect content-type header
 *
 * @param response - Supertest response
 * @param contentType - Expected content type (default: 'application/json')
 */
export function expectContentType(
  response: request.Response,
  contentType: string = 'application/json',
): void {
  expect(response.headers['content-type']).toContain(contentType);
}

/**
 * Expect CORS headers
 *
 * @param response - Supertest response
 * @param origin - Expected allowed origin
 */
export function expectCorsHeaders(response: request.Response, origin?: string): void {
  expect(response.headers).toHaveProperty('access-control-allow-origin');

  if (origin) {
    expect(response.headers['access-control-allow-origin']).toBe(origin);
  }
}

/**
 * Expect security headers
 *
 * @param response - Supertest response
 */
export function expectSecurityHeaders(response: request.Response): void {
  const securityHeaders = ['x-content-type-options', 'x-frame-options', 'x-xss-protection'];

  securityHeaders.forEach(header => {
    expect(response.headers).toHaveProperty(header);
  });
}

/**
 * Create a request builder for fluent API testing
 *
 * @param app - NestJS application instance
 * @returns Request builder instance
 *
 * @example
 * ```typescript
 * const builder = createRequestBuilder(app);
 * const response = await builder
 *   .get('/canvas')
 *   .withAuth(token)
 *   .withQuery({ page: 1 })
 *   .expect(200)
 *   .execute();
 * ```
 */
export function createRequestBuilder(app: INestApplication) {
  return new RequestBuilder(app);
}

/**
 * Fluent request builder class
 */
export class RequestBuilder {
  private app: INestApplication;
  private method: 'get' | 'post' | 'put' | 'patch' | 'delete' = 'get';
  private path: string = '';
  private token?: string;
  private headers: Record<string, string> = {};
  private queryParams: Record<string, string | number | boolean> = {};
  private body?: Record<string, unknown>;
  private expectedStatus?: number;

  constructor(app: INestApplication) {
    this.app = app;
  }

  get(path: string): RequestBuilder {
    this.method = 'get';
    this.path = path;
    return this;
  }

  post(path: string): RequestBuilder {
    this.method = 'post';
    this.path = path;
    return this;
  }

  put(path: string): RequestBuilder {
    this.method = 'put';
    this.path = path;
    return this;
  }

  patch(path: string): RequestBuilder {
    this.method = 'patch';
    this.path = path;
    return this;
  }

  delete(path: string): RequestBuilder {
    this.method = 'delete';
    this.path = path;
    return this;
  }

  withAuth(token: string): RequestBuilder {
    this.token = token;
    return this;
  }

  withHeader(key: string, value: string): RequestBuilder {
    this.headers[key] = value;
    return this;
  }

  withQuery(params: Record<string, string | number | boolean>): RequestBuilder {
    this.queryParams = { ...this.queryParams, ...params };
    return this;
  }

  withBody(body: Record<string, unknown>): RequestBuilder {
    this.body = body;
    return this;
  }

  expect(status: number): RequestBuilder {
    this.expectedStatus = status;
    return this;
  }

  async execute(): Promise<request.Response> {
    const req = authenticatedRequest(
      this.app,
      this.method,
      this.path,
      {
        token: this.token,
        headers: this.headers,
        query: this.queryParams,
      },
      this.body,
    );

    if (this.expectedStatus) {
      return req.expect(this.expectedStatus);
    }

    return req;
  }
}

/**
 * Batch request helper for parallel API calls
 *
 * @param app - NestJS application instance
 * @param requests - Array of request configurations
 * @returns Array of responses
 *
 * @example
 * ```typescript
 * const responses = await batchRequests(app, [
 *   { method: 'get', path: '/canvas/1', token },
 *   { method: 'get', path: '/canvas/2', token },
 *   { method: 'get', path: '/canvas/3', token },
 * ]);
 * ```
 */
export async function batchRequests(
  app: INestApplication,
  requests: Array<{
    method: 'get' | 'post' | 'put' | 'patch' | 'delete';
    path: string;
    token?: string;
    body?: Record<string, unknown>;
  }>,
): Promise<request.Response[]> {
  const promises = requests.map(req =>
    authenticatedRequest(app, req.method, req.path, { token: req.token }, req.body),
  );

  return Promise.all(promises);
}

/**
 * Retry a request until it succeeds or times out
 *
 * @param requestFn - Function that returns a supertest request
 * @param options - Retry options
 * @returns Response
 */
export async function retryRequest(
  requestFn: () => request.Test,
  options: {
    maxRetries?: number;
    delayMs?: number;
    expectedStatus?: number;
  } = {},
): Promise<request.Response> {
  const { maxRetries = 3, delayMs = 1000, expectedStatus = 200 } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await requestFn();

      if (response.status === expectedStatus) {
        return response;
      }

      lastError = new Error(`Unexpected status: ${response.status}`);
    } catch (error) {
      lastError = error as Error;
    }

    if (attempt < maxRetries - 1) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  throw lastError || new Error('Request failed after retries');
}

/**
 * Measure request response time
 *
 * @param requestFn - Function that returns a supertest request
 * @returns Response with timing information
 */
export async function measureRequestTime(
  requestFn: () => request.Test,
): Promise<{ response: request.Response; durationMs: number }> {
  const startTime = Date.now();
  const response = await requestFn();
  const durationMs = Date.now() - startTime;

  return { response, durationMs };
}

/**
 * Assert response time is within threshold
 *
 * @param requestFn - Function that returns a supertest request
 * @param maxDurationMs - Maximum allowed duration in milliseconds
 */
export async function expectFastResponse(
  requestFn: () => request.Test,
  maxDurationMs: number = 1000,
): Promise<request.Response> {
  const { response, durationMs } = await measureRequestTime(requestFn);

  expect(durationMs).toBeLessThan(maxDurationMs);

  return response;
}
