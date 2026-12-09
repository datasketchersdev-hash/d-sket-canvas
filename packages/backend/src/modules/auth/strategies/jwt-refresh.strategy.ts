import { Injectable, Inject, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { User } from '../../../entities/user.entity';
import { AUTH_USER_REPOSITORY, IAuthUserRepository } from '../repositories';

/**
 * JWT Refresh Payload interface
 */
export interface JwtRefreshPayload {
  sub: string; // User ID
  email: string;
  iat?: number;
  exp?: number;
}

/**
 * JWT Refresh Strategy for refresh token validation
 *
 * This strategy validates JWT refresh tokens and passes them along
 * for additional validation (checking against stored hash).
 * Refresh tokens are long-lived (7 days).
 */
@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(
    private readonly configService: ConfigService,
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepository: IAuthUserRepository,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromBodyField('refreshToken'),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.refreshSecret'),
      passReqToCallback: true,
    });
  }

  /**
   * Validate refresh token payload
   * @param req - Express request object (contains the refresh token)
   * @param payload - Decoded JWT payload
   * @returns User object with refreshToken attached
   * @throws UnauthorizedException if user not found
   */
  async validate(
    req: Request,
    payload: JwtRefreshPayload,
  ): Promise<User & { refreshToken: string }> {
    const refreshToken = req.body?.refreshToken;

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token not provided');
    }

    const user = await this.userRepository.findOne({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return { ...user, refreshToken };
  }
}
