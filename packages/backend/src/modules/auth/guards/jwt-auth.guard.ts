import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * JWT Auth Guard
 *
 * This guard protects routes requiring JWT access token authentication.
 * It automatically skips validation for routes marked as @Public().
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Check if the route can be activated
   * @param context - Execution context
   * @returns Boolean or Promise/Observable indicating if access is allowed
   */
  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    // Check if the route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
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
      const message = info?.message || 'Invalid or expired access token';
      throw err || new UnauthorizedException(message);
    }
    return user;
  }
}
