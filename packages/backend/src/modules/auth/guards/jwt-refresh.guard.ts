import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * JWT Refresh Auth Guard
 *
 * This guard validates JWT refresh tokens for the token refresh endpoint.
 */
@Injectable()
export class JwtRefreshAuthGuard extends AuthGuard('jwt-refresh') {
  /**
   * Handle request after passport validation
   * @param err - Error if any
   * @param user - Validated user with refresh token
   * @param info - Additional info from passport
   * @returns User object with refresh token
   * @throws UnauthorizedException if validation failed
   */
  handleRequest<TUser = unknown>(
    err: Error | null,
    user: TUser,
    info: { message?: string } | undefined,
  ): TUser {
    if (err || !user) {
      const message = info?.message || 'Invalid or expired refresh token';
      throw err || new UnauthorizedException(message);
    }
    return user;
  }
}
