import { Injectable, Inject, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { User } from '../../../entities/user.entity';
import { AUTH_USER_REPOSITORY, IAuthUserRepository } from '../repositories';
import { RedisConfigService } from '../../../common/config/redis.config';
import { blacklistKey } from '../token-revocation';

/**
 * JWT Payload interface
 */
export interface JwtPayload {
  sub: string; // User ID
  email: string;
  iat?: number;
  exp?: number;
}

/**
 * Custom JWT extractor: Authorization header 또는 query parameter에서 토큰 추출
 * SSE(EventSource)는 커스텀 헤더를 지원하지 않아 query parameter fallback 필요
 */
export const extractAccessToken = (req: Request): string | null => {
  // 1. Authorization header에서 먼저 시도
  const fromHeader = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (fromHeader) {
    return fromHeader;
  }

  // 2. SSE용 query parameter fallback
  return typeof req.query?.token === 'string' ? req.query.token : null;
};

/**
 * JWT Strategy for access token validation
 *
 * This strategy validates JWT access tokens from the Authorization header
 * or query parameter (for SSE connections).
 * Access tokens are short-lived (15 minutes) for security.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly configService: ConfigService,
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepository: IAuthUserRepository,
    private readonly redisConfig: RedisConfigService,
  ) {
    super({
      jwtFromRequest: extractAccessToken,
      passReqToCallback: true,
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.secret'),
    });
  }

  /**
   * Validate JWT payload and return user
   * @param payload - Decoded JWT payload
   * @returns User object if valid
   * @throws UnauthorizedException if user not found
   */
  async validate(req: Request, payload: JwtPayload): Promise<User> {
    const token = extractAccessToken(req);
    if (!token || await this.redisConfig.getClient().exists(blacklistKey(token))) {
      throw new UnauthorizedException('Access token is no longer valid');
    }
    const user = await this.userRepository.findOne({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return user;
  }
}
