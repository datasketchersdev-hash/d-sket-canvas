import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import { RedisConfigService } from '../../common/config/redis.config';
import type { OAuthUserProfile } from './auth.service';

const BINDING_COOKIE = 'canvas_google_auth';
const TTL_SECONDS = 600;
const BINDING_TTL_MS = TTL_SECONDS * 2 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CONSUME = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0`;

export type GoogleCompletionMode = 'signup' | 'link';

interface PendingGoogleIdentity {
  binding: string;
  profile: OAuthUserProfile;
  mode: GoogleCompletionMode;
}

@Injectable()
export class GoogleOAuthStateService {
  constructor(private readonly config: ConfigService, private readonly redisConfig: RedisConfigService) {}

  async begin(request: Request, response: Response): Promise<string> {
    const secure = this.config.get<string>('NODE_ENV') === 'production';
    const binding = this.readToken(request.cookies?.[this.bindingCookieName()]) ?? this.randomToken();
    const state = this.randomToken();
    await this.redisConfig.getClient().set(this.stateKey(state), binding, 'EX', TTL_SECONDS);
    response.cookie(this.bindingCookieName(), binding, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: BINDING_TTL_MS,
    });
    return state;
  }

  async verifyCallback(request: Request): Promise<void> {
    const state = this.readToken(request.query.state);
    const binding = this.requireBinding(request);
    if (!state || !await this.consume(this.stateKey(state), binding)) {
      throw new UnauthorizedException('Google sign-in expired. Start again.');
    }
  }

  async stage(request: Request, profile: OAuthUserProfile, mode: GoogleCompletionMode): Promise<string> {
    const attempt = this.randomToken();
    const value: PendingGoogleIdentity = { binding: this.requireBinding(request), profile, mode };
    await this.redisConfig.getClient().set(this.pendingKey(attempt), JSON.stringify(value), 'EX', TTL_SECONDS);
    return attempt;
  }

  async readPending(request: Request, attempt: unknown): Promise<PendingGoogleIdentity & { attempt: string; raw: string }> {
    const token = this.readToken(attempt);
    const binding = this.requireBinding(request);
    const raw = token && await this.redisConfig.getClient().get(this.pendingKey(token));
    const pending = raw ? JSON.parse(raw) as PendingGoogleIdentity : null;
    if (!token || !raw || pending?.binding !== binding) {
      throw new UnauthorizedException('Google sign-in expired. Start again.');
    }
    return { ...pending, attempt: token, raw };
  }

  async consumePending(attempt: string, raw: string): Promise<void> {
    if (!await this.consume(this.pendingKey(attempt), raw)) {
      throw new UnauthorizedException('Google sign-in expired. Start again.');
    }
  }

  private stateKey(state: string): string {
    return `canvas:auth:google:state:${state}`;
  }

  private pendingKey(attempt: string): string {
    return `canvas:auth:google:pending:${attempt}`;
  }

  private randomToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private readToken(value: unknown): string | undefined {
    return typeof value === 'string' && TOKEN_PATTERN.test(value) ? value : undefined;
  }

  private requireBinding(request: Request): string {
    const binding = this.readToken(request.cookies?.[this.bindingCookieName()]);
    if (!binding) throw new UnauthorizedException('Google sign-in expired. Start again.');
    return binding;
  }

  private bindingCookieName(): string {
    return this.config.get<string>('NODE_ENV') === 'production' ? `__Host-${BINDING_COOKIE}` : BINDING_COOKIE;
  }

  private async consume(key: string, value: string): Promise<boolean> {
    return (await this.redisConfig.getClient().eval(CONSUME, 1, key, value)) === 1;
  }
}
