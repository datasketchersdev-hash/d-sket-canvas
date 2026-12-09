import { ConfigService } from '@nestjs/config';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { GoogleAuthGuard } from '../guards/google-auth.guard';
import { GoogleOAuthStateService } from '../google-oauth-state.service';
import { googleOAuthRedirect } from '../google-redirect.utils';

const publicOrigin = 'https://selfhost.example.invalid';

jest.mock('../auth.service', () => ({ AuthService: class AuthService {} }));

describe('Google OAuth public callback regression', () => {
  afterEach(() => jest.restoreAllMocks());

  function setup() {
    const values: Record<string, string | undefined> = {
      frontendUrl: publicOrigin,
      NODE_ENV: 'production',
      'oauth.google.clientId': 'synthetic-client',
      'oauth.google.clientSecret': 'synthetic-secret',
    };
    // Do not let Jest's process.env.NODE_ENV=test override the production fixture.
    const config = {
      get: (key: string, fallback?: string) => values[key] ?? fallback,
    } as ConfigService;
    const generateTokens = jest.fn().mockResolvedValue({
      accessToken: 'synthetic-access-only',
      refreshToken: 'synthetic-refresh-only',
    });
    const user = { id: 'synthetic-user', email: 'oauth-regression@example.invalid' };
    const state = {
      begin: jest.fn().mockResolvedValue('synthetic-state'),
      verifyCallback: jest.fn().mockResolvedValue(undefined),
    } as unknown as GoogleOAuthStateService;
    const auth = {
      generateTokens,
      getGoogleAccountStep: jest.fn().mockResolvedValue('login'),
      authenticateOAuthUser: jest.fn().mockResolvedValue({ user, createdAccount: false }),
    } as unknown as AuthService;
    const controller = new AuthController(auth, config, state);
    const response = { cookie: jest.fn(), redirect: jest.fn(), setHeader: jest.fn() } as unknown as Response;
    const request = {
      user: { googleIdentity: { providerId: 'synthetic-google', email: user.email, name: 'Synthetic', avatar: null } },
      headers: { host: 'attacker.invalid', 'x-forwarded-host': 'attacker.invalid' },
    } as unknown as Request;
    return { config, controller, response, request, generateTokens, state };
  }

  it('returns a successful authenticated user to the public frontend, ignoring forged hosts', async () => {
    const { controller, response, request } = setup();
    await controller.googleAuthCallback(request, response);
    expect(response.redirect).toHaveBeenCalledWith(
      publicOrigin + '/auth/callback/google?success=true',
    );
    expect(String((response.redirect as jest.Mock).mock.calls[0][0])).not.toContain('token');
  });

  it('keeps production OAuth cookies secure, httpOnly, same-site and host-only', async () => {
    const { controller, response, request } = setup();
    await controller.googleAuthCallback(request, response);
    const calls = (response.cookie as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls.map(call => call[0])).toEqual(['access_token', 'refresh_token']);
    for (const [, , options] of calls) {
      expect(options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
      expect(options).not.toHaveProperty('domain');
    }
    expect(calls[0][2].maxAge).toBe(15 * 60 * 1000);
    expect(calls[1][2].maxAge).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('never issues cookies or redirects a callback without an authenticated user', async () => {
    const { controller, response, generateTokens } = setup();
    await expect(controller.googleAuthCallback({} as Request, response)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(generateTokens).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.redirect).not.toHaveBeenCalled();
  });

  it('returns provider failures to the same public origin without reflecting error details', async () => {
    const { config, response, state } = setup();
    const passport = Object.getPrototypeOf(GoogleAuthGuard.prototype);
    jest
      .spyOn(passport, 'canActivate')
      .mockRejectedValue(new Error('synthetic provider detail must not be reflected'));
    const guard = new GoogleAuthGuard(config, state);
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          path: '/api/v1/auth/google/callback',
          query: { code: 'synthetic-code' },
          headers: { host: 'attacker.invalid', 'x-forwarded-host': 'attacker.invalid' },
        }),
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    expect(await guard.canActivate(context)).toBe(false);
    const location = (response.redirect as jest.Mock).mock.calls[0][0] as string;
    expect(location).toBe(googleOAuthRedirect(publicOrigin, false));
    expect(new URL(location).origin).toBe(publicOrigin);
    expect(new URL(location).pathname).toBe('/auth/callback/google');
    expect(new URL(location).searchParams.get('error')).toBe('oauth_failed');
    expect(location).not.toContain('synthetic');
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it('does not turn OAuth start failures into an authenticated callback', async () => {
    const { config, response, state } = setup();
    const passport = Object.getPrototypeOf(GoogleAuthGuard.prototype);
    const failure = new Error('synthetic start failure');
    jest.spyOn(passport, 'canActivate').mockRejectedValue(failure);
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ path: '/api/v1/auth/google', query: {} }),
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    await expect(new GoogleAuthGuard(config, state).canActivate(context)).rejects.toBe(failure);
    expect(response.redirect).not.toHaveBeenCalled();
  });
});
