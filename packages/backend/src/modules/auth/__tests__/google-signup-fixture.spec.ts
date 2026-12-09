import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import * as cookieParser from 'cookie-parser';
import * as request from 'supertest';
import type { Profile } from 'passport-google-oauth20';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { GoogleOAuthStateService } from '../google-oauth-state.service';
import { GoogleStrategy } from '../strategies/google.strategy';
import { LocalStrategy } from '../strategies/local.strategy';
import { RedisConfigService } from '../../../common/config/redis.config';
import { AuthProvider } from '../../../entities/user.entity';

describe('Google OAuth HTTP fixture', () => {
  let app: INestApplication;
  const origin = 'https://canvas.test.invalid';
  const callback = origin + '/api/v1/auth/google/callback';
  const prefix = '/api/v1/auth';
  const existing = { id: 'original-account', email: 'visitor@example.invalid', name: 'Visitor' };
  const exchange = jest.fn();
  const auth = {
    authenticateOAuthUser: jest.fn(), getGoogleAccountStep: jest.fn(),
    validateUser: jest.fn(), login: jest.fn(), register: jest.fn(),
  };
  let verifiedEmail: boolean;
  let emailOptions: { CANVAS_EMAIL_LOGIN_ENABLED?: string; CANVAS_EMAIL_SIGNUP_ENABLED?: string };

  beforeEach(async () => {
    jest.resetAllMocks();
    verifiedEmail = true;
    const rows = new Map<string, string>();
    const settings = {
      frontendUrl: origin,
      CANVAS_EMAIL_LOGIN_ENABLED: 'false',
      CANVAS_EMAIL_SIGNUP_ENABLED: 'false',
      'oauth.google.clientId': 'local-fixture-client',
      'oauth.google.clientSecret': 'local-fixture-secret',
      'oauth.google.callbackUrl': callback,
    };
    emailOptions = settings;
    const config = new ConfigService(settings);
    const strategy = new GoogleStrategy(config);
    jest.spyOn(strategy, 'userProfile').mockImplementation((_token, done) => done(null, {
      id: 'fixture-subject', provider: 'google', displayName: 'Visitor',
      emails: [{ value: existing.email, verified: verifiedEmail }],
    } as Profile));
    exchange.mockImplementation((_code, _options, done) => done(null, 'fixture-access', 'fixture-refresh', {}));
    // Keep the real Passport redirect and verify callback, replacing only the provider network calls.
    const client = (strategy as unknown as { _oauth2: { getOAuthAccessToken: typeof exchange } })._oauth2;
    client.getOAuthAccessToken = exchange;
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ session: false })],
      controllers: [AuthController],
      providers: [
        GoogleOAuthStateService,
        LocalStrategy,
        { provide: ConfigService, useValue: config },
        { provide: AuthService, useValue: auth },
        { provide: RedisConfigService, useValue: { getClient: () => ({
          set: async (key: string, value: string) => rows.set(key, value),
          get: async (key: string) => rows.get(key) ?? null,
          eval: async (_script: string, _keyCount: number, key: string, expected: string) =>
            rows.get(key) === expected && rows.delete(key) ? 1 : 0,
        }) } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();
  });

  afterEach(async () => { await app?.close(); });

  async function start(browser: ReturnType<typeof request.agent>) {
    const response = await browser.get(`${prefix}/google`)
      .query({ state: 'injected-state', redirect_uri: 'https://example.invalid', coupon: 'example' })
      .expect('Cache-Control', 'no-store').expect(302);
    const redirect = new URL(response.headers.location ?? '');
    const state = redirect.searchParams.get('state');
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(redirect.searchParams.get('redirect_uri')).toBe(callback);
    expect(redirect.searchParams.get('scope')).toBe('openid email profile');
    expect(redirect.searchParams.has('coupon')).toBe(false);
    return state;
  }

  it('binds the callback and signup to one browser and records one completed signup', async () => {
    auth.getGoogleAccountStep.mockResolvedValue('signup');
    auth.authenticateOAuthUser.mockResolvedValue({ user: existing, createdAccount: true });
    auth.login.mockResolvedValue({ accessToken: 'fixture-canvas-token', user: existing });
    const browser = request.agent(app.getHttpServer());
    const state = await start(browser);

    const unrelated = await request(app.getHttpServer()).get(`${prefix}/google/callback`)
      .query({ code: 'fixture-code', state }).expect(302);
    expect(new URL(unrelated.headers.location ?? '').searchParams.get('error')).toBe('oauth_failed');
    expect(exchange).not.toHaveBeenCalled();

    const staged = await browser.get(`${prefix}/google/callback`).query({ code: 'fixture-code', state }).expect(302);
    const location = new URL(staged.headers.location ?? '');
    const attempt = location.searchParams.get('complete');
    expect(location.origin).toBe(origin);
    expect(attempt).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(auth.authenticateOAuthUser).not.toHaveBeenCalled();
    await browser.get(`${prefix}/google/callback`).query({ code: 'fixture-code', state }).expect(302);
    expect(exchange).toHaveBeenCalledTimes(1);

    await request(app.getHttpServer()).get(`${prefix}/google/pending`).query({ attempt }).expect(401);
    await browser.get(`${prefix}/google/pending`).query({ attempt }).expect(200, { mode: 'signup', termsVersion: '2026-12-08' });
    await browser.post(`${prefix}/google/complete`).send({ attempt, password: {} }).expect(400);
    await browser.post(`${prefix}/google/complete`).send({ attempt, termsVersion: 'old' }).expect(400);
    const completed = await browser.post(`${prefix}/google/complete`).send({ attempt, termsVersion: '2026-12-08' }).expect(200);
    expect(completed.body).toMatchObject({ createdAccount: true, user: { id: existing.id } });
    expect(auth.authenticateOAuthUser).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'fixture-subject', email: existing.email }),
      AuthProvider.GOOGLE, { termsVersion: '2026-12-08' },
    );
    await browser.post(`${prefix}/google/complete`).send({ attempt, termsVersion: '2026-12-08' }).expect(401);
    expect(auth.authenticateOAuthUser).toHaveBeenCalledTimes(1);
  });

  it('rejects an unverified provider email before looking up an account', async () => {
    verifiedEmail = false;
    const browser = request.agent(app.getHttpServer());
    const state = await start(browser);
    const response = await browser.get(`${prefix}/google/callback`).query({ code: 'fixture-code', state }).expect(302);
    expect(new URL(response.headers.location ?? '').searchParams.get('error')).toBe('oauth_failed');
    expect(auth.getGoogleAccountStep).not.toHaveBeenCalled();
  });

  it('does not exchange an authorization code at the initiation route', async () => {
    await request(app.getHttpServer()).get(`${prefix}/google`)
      .query({ code: 'fixture-code' }).expect(400);
    expect(exchange).not.toHaveBeenCalled();
  });

  it('requires legacy password proof, then links without creating a new account', async () => {
    auth.getGoogleAccountStep.mockResolvedValue('link');
    auth.validateUser.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);
    auth.authenticateOAuthUser.mockResolvedValue({ user: existing, createdAccount: false });
    auth.login.mockResolvedValue({ accessToken: 'fixture-canvas-token', user: existing });
    const browser = request.agent(app.getHttpServer());
    const state = await start(browser);
    const response = await browser.get(`${prefix}/google/callback`).query({ code: 'fixture-code', state }).expect(302);
    const attempt = new URL(response.headers.location ?? '').searchParams.get('complete');
    await browser.post(`${prefix}/google/complete`).send({ attempt, password: 'incorrect-fixture' }).expect(401);
    expect(auth.authenticateOAuthUser).not.toHaveBeenCalled();
    const completion = await browser.post(`${prefix}/google/complete`).send({ attempt, password: 'correct-fixture' }).expect(200);
    expect(completion.body).toMatchObject({ user: { id: existing.id }, createdAccount: false });
    expect(auth.authenticateOAuthUser).toHaveBeenCalledWith(expect.anything(), AuthProvider.GOOGLE, {
      authenticatedLocalUserId: existing.id,
    });
  });

  it('advertises Google-only auth and blocks both direct email endpoints', async () => {
    await request(app.getHttpServer()).get(`${prefix}/capabilities`).expect(200, {
      googleEnabled: true, emailLoginEnabled: false, emailSignupEnabled: false,
    });
    await request(app.getHttpServer()).post(`${prefix}/register`).send({
      email: 'new@example.invalid', password: 'Fixture123', name: 'Fixture user',
    }).expect(403);
    const login = await request(app.getHttpServer()).post(`${prefix}/login`).send({
      email: existing.email, password: 'Fixture123',
    }).expect(403);
    expect(login.body).toMatchObject({ code: 'EMAIL_LOGIN_DISABLED' });
    expect(auth.register).not.toHaveBeenCalled();
    expect(auth.validateUser).not.toHaveBeenCalled();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('preserves default email login and registration in other environments', async () => {
    delete emailOptions.CANVAS_EMAIL_LOGIN_ENABLED;
    delete emailOptions.CANVAS_EMAIL_SIGNUP_ENABLED;
    const tokens = { accessToken: 'fixture-canvas-token', user: existing };
    const credentials = { email: existing.email, password: 'Fixture123' };
    auth.validateUser.mockResolvedValue(existing);
    auth.login.mockResolvedValue(tokens);
    auth.register.mockResolvedValue(tokens);
    const server = request(app.getHttpServer());
    await server.get(`${prefix}/capabilities`).expect(200, {
      googleEnabled: true, emailLoginEnabled: true, emailSignupEnabled: true,
    });
    await server.post(`${prefix}/login`).send(credentials).expect(200, tokens);
    await server.post(`${prefix}/register`).send({ ...credentials, name: 'Visitor' }).expect(201, tokens);
  });
});
