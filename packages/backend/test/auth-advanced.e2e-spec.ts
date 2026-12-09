import { createHash } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request = require('supertest');
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { User } from '../src/entities/user.entity';
import { Session } from '../src/entities/session.entity';
import { AuthService } from '../src/modules/auth/auth.service';

/**
 * Advanced Authentication E2E Tests
 *
 * Integration tests for advanced authentication flows including:
 * - OAuth integration (Google, GitHub)
 * - JWT token refresh and rotation
 * - Session management
 * - Password reset flow
 * - Account lockout / rate limiting
 * - Multi-device login handling
 */
describe('Authentication Advanced (e2e)', () => {
  let app: INestApplication;
  let userRepository: Repository<User>;
  let authService: AuthService;
  let sessions: Repository<Session>;

  const API_PREFIX = '/api/v1';

  // Test users
  let testUserId: string;
  let testUserEmail: string;
  let testUserPassword: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
      }),
    );

    await app.init();

    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    authService = moduleFixture.get<AuthService>(AuthService);
    sessions = moduleFixture.get(getRepositoryToken(Session));

    // Create test user
    testUserEmail = `auth-advanced-${Date.now()}@example.com`;
    testUserPassword = 'AdvancedTest123!';

    const account = await authService.register({
      email: testUserEmail,
      name: 'Auth Advanced Test User',
      password: testUserPassword,
    });
    testUserId = account.user.id;
  });

  afterAll(async () => {
    // Cleanup
    try {
      if (testUserId) await userRepository.delete(testUserId);
    } finally {
      await app?.close();
    }
  });

  describe('POST /auth/refresh', () => {
    let accessToken: string;
    let refreshToken: string;

    beforeEach(async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      ({ accessToken, refreshToken } = await authService.generateTokens(user));
    });

    it('should refresh access token with valid refresh token', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/refresh`)
        .send({ refreshToken })
        .expect(200);

      expect(typeof response.body.accessToken).toBe('string');
      expect(typeof response.body.refreshToken).toBe('string');
      expect(new Set([response.body.accessToken, accessToken]).size).toBe(2);
    });

    it('should return 401 with invalid refresh token', async () => {
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/refresh`)
        .send({ refreshToken: 'invalid-refresh-token' })
        .expect(401);
    });

    it('should return 401 with expired refresh token', async () => {
      // Create an expired token (mock)
      const expiredToken =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLWlkIiwiZXhwIjoxNTAwMDAwMDAwfQ.EXPIRED';

      await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/refresh`)
        .send({ refreshToken: expiredToken })
        .expect(401);
    });

    it('should not accept refresh token as access token', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${refreshToken}`);

      // Should fail because refresh token is not valid as access token
      expect(response.status).not.toBe(200);
    });

    it('should rotate refresh token on each refresh', async () => {
      const refresh = (token: string) => request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/refresh`)
        .send({ refreshToken: token })
        .expect(200);
      const first = await refresh(refreshToken);
      expect(typeof first.body.refreshToken).toBe('string');
      expect(new Set([first.body.refreshToken, refreshToken]).size).toBe(2);
      const second = await refresh(first.body.refreshToken);
      expect(typeof second.body.refreshToken).toBe('string');
      expect(new Set([second.body.refreshToken, first.body.refreshToken]).size).toBe(2);
    });
  });

  describe('GET /auth/me', () => {
    let accessToken: string;

    beforeEach(async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      ({ accessToken } = await authService.generateTokens(user));
    });

    it('should return current user profile with valid token', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('email', testUserEmail);
      expect(response.body).not.toHaveProperty('password');
    });

    it('should return 401 without authentication token', async () => {
      await request(app.getHttpServer()).get(`${API_PREFIX}/auth/me`).expect(401);
    });

    it('should return 401 with invalid token', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });

    it('should return 401 with malformed authorization header', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', 'InvalidFormat token')
        .expect(401);
    });
  });

  describe('POST /auth/logout', () => {
    it('ends the session and rejects subsequent refresh attempts with that token', async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      const session = await authService.generateTokens(user);
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/logout`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ refreshToken: session.refreshToken })
        .expect(200);
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/refresh`)
        .send({ refreshToken: session.refreshToken })
        .expect(401);
    });

    it('rejects access with the logged-out session token', async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      const session = await authService.generateTokens(user);
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/logout`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ refreshToken: session.refreshToken })
        .expect(200);
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    });

    it('rejects a second logout with the same token', async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      const session = await authService.generateTokens(user);
      const logout = () => request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/logout`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ refreshToken: session.refreshToken });
      await logout().expect(200);
      await logout().expect(401);
    });

    it('keeps a newer login usable when an older device logs out', async () => {
      const http = request(app.getHttpServer());
      const credentials = { email: testUserEmail, password: testUserPassword };
      const first = await http.post(`${API_PREFIX}/auth/login`).send(credentials).expect(200);
      const second = await http.post(`${API_PREFIX}/auth/login`).send(credentials).expect(200);

      await http.post(`${API_PREFIX}/auth/logout`)
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .send({ refreshToken: first.body.refreshToken })
        .expect(200);
      await http.get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${second.body.accessToken}`)
        .expect(200);
      await http.post(`${API_PREFIX}/auth/refresh`).send({ refreshToken: second.body.refreshToken }).expect(200);
    });
  });

  // AuthController provides authenticated password changes. A recovery-email flow has no route yet.
  it.todo('requests recovery email for a registered address without disclosing whether another address exists');
  it.todo('validates recovery email addresses and enforces the recovery-specific request limit');
  it.todo('resets a password using a delivered token and validates matching passwords');
  it.todo('rejects previous refresh tokens after a successful password reset');

  describe('OAuth Integration (Google)', () => {
    it('should redirect to Google OAuth login page', async () => {
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/google`)
        .expect(302); // Redirect

      expect(response.headers.location).toMatch(/accounts\.google\.com/);
    });

    it('should handle Google OAuth callback', async () => {
      // This would need actual OAuth setup
      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/google/callback`)
        .query({
          error: 'access_denied',
        });

      expect(response.status).toBe(302);
      const location = new URL(response.get('Location') ?? '');
      expect(location.pathname).toBe('/auth/callback/google');
      expect(location.searchParams.get('error')).toBe('oauth_failed');
    });

  });

  describe('disabled GitHub OAuth', () => {
    it.each(['github', 'github/callback'])('does not expose /auth/%s', async path => {
      await request(app.getHttpServer()).get(`${API_PREFIX}/auth/${path}`).expect(404);
    });
  });

  describe('Session Management', () => {
    let accessToken: string;

    beforeEach(async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      ({ accessToken } = await authService.generateTokens(user));
    });

    it('should maintain session across multiple requests', async () => {
      // First request
      const response1 = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${accessToken}`);

      // Second request with same token
      const response2 = await request(app.getHttpServer())
        .get(`${API_PREFIX}/auth/me`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response1.status).toBe(200);
      expect(response2.status).toBe(200);
      expect(response1.body.id).toBe(response2.body.id);
    });

    it.todo('ends multiple device sessions once logout-all has a supported endpoint');
  });

  describe('Account Security', () => {
    it('should not return password field in responses', async () => {
      const loginResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/auth/login`)
        .send({
          email: testUserEmail,
          password: testUserPassword,
        });

      expect(loginResponse.status).toBe(200);
      expect(loginResponse.body.user).not.toHaveProperty('password');
      expect(loginResponse.body.user).not.toHaveProperty('passwordHash');
    });

    it('should hash passwords in database', async () => {
      const user = await userRepository.findOneOrFail({
        where: { email: testUserEmail },
        select: { passwordHash: true },
      });
      expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    });

    it.todo('checks HTTPS against a deployed TLS endpoint');
    it('persists a hash for the refresh token issued to the user', async () => {
      const user = await userRepository.findOneByOrFail({ id: testUserId });
      const { refreshToken } = await authService.generateTokens(user);
      const session = await sessions.findOneByOrFail({ userId: user.id });
      expect(session.refreshTokenHash).toBe('sha256:' + createHash('sha256').update(refreshToken).digest('hex'));
    });

  });

  // No verification-token or TOTP endpoints are registered in AuthController.
  it.todo('checks verification email delivery, resend and token confirmation with a local mail fixture');
  it.todo('checks access before verification if email verification becomes required');
  it.todo('enrolls TOTP, verifies a generated code and disables it when the second-factor flow is available');
});
