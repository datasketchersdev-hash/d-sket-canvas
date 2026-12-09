import { BadRequestException, Injectable, ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { googleOAuthConfigured, googleOAuthRedirect } from '../google-redirect.utils';
import { GoogleOAuthStateService } from '../google-oauth-state.service';

interface GoogleOAuthRequest extends Request {
  googleOAuthState?: string;
}

/** Starts Google OAuth only when an operator has configured the client. */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(private readonly configService: ConfigService, private readonly oauthState: GoogleOAuthStateService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!googleOAuthConfigured(this.configService)) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_OAUTH_UNAVAILABLE',
        message: 'Google sign-in is temporarily unavailable. Please use email sign-in.',
      });
    }
    const http = context.switchToHttp();
    const request = http.getRequest<GoogleOAuthRequest>();
    const response = http.getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    const isCallback = request.path.endsWith('/auth/google/callback');
    try {
      if (isCallback) {
        await this.oauthState.verifyCallback(request);
        if (typeof request.query.code !== 'string' && typeof request.query.error !== 'string') {
          throw new BadRequestException('Invalid Google callback');
        }
      } else {
        if (request.query.code !== undefined || request.query.error !== undefined) {
          throw new BadRequestException('Invalid Google sign-in request');
        }
        request.googleOAuthState = await this.oauthState.begin(request, response);
      }
      return (await super.canActivate(context)) as boolean;
    } catch (error) {
      if (!isCallback) throw error;
      // Keep provider errors and credentials out of the URL and response.
      const frontendUrl = this.configService.get<string>('frontendUrl', 'http://localhost:3000');
      response.redirect(googleOAuthRedirect(frontendUrl, false));
      return false;
    }
  }

  getAuthenticateOptions(context: ExecutionContext) {
    const state = context.switchToHttp().getRequest<GoogleOAuthRequest>().googleOAuthState;
    return state ? { state } : undefined;
  }
}
