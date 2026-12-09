import { ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { emailLoginEnabled } from '../google-redirect.utils';

/**
 * Local Auth Guard
 *
 * This guard validates email/password credentials for traditional login.
 */
@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (!emailLoginEnabled(this.config)) {
      throw new ForbiddenException({ code: 'EMAIL_LOGIN_DISABLED', message: 'Sign in with Google.' });
    }
    return super.canActivate(context);
  }

  /**
   * Handle request after passport validation
   * @param err - Error if any
   * @param user - Validated user
   * @param info - Additional info from passport
   * @returns User object
   * @throws UnauthorizedException if validation failed
   */
  handleRequest<TUser = unknown>(
    err: Error | null,
    user: TUser,
    info: { message?: string } | undefined,
  ): TUser {
    if (err || !user) {
      const message = info?.message || 'Invalid email or password';
      throw err || new UnauthorizedException(message);
    }
    return user;
  }
}
