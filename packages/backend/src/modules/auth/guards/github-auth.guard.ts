import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * GitHub Auth Guard
 *
 * This guard initiates the GitHub OAuth2 authentication flow.
 */
@Injectable()
export class GitHubAuthGuard extends AuthGuard('github') {
  /**
   * Check if the route can be activated
   * @param context - Execution context
   * @returns Promise indicating if access is allowed
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    return (await super.canActivate(context)) as boolean;
  }
}
