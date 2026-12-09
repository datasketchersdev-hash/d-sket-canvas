import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-github2';
import { AuthService } from '../auth.service';
import { AuthProvider } from '../../../entities/user.entity';

/**
 * GitHub OAuth Strategy
 *
 * This strategy handles GitHub OAuth2 authentication flow.
 * Users can sign in with their GitHub accounts.
 */
@Injectable()
export class GitHubStrategy extends PassportStrategy(Strategy, 'github') {
  constructor(
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.get<string>('oauth.github.clientId'),
      clientSecret: configService.get<string>('oauth.github.clientSecret'),
      callbackURL: configService.get<string>('oauth.github.callbackUrl'),
      scope: ['user:email'],
    });
  }

  /**
   * Validate GitHub OAuth callback
   * @param accessToken - GitHub access token
   * @param refreshToken - GitHub refresh token
   * @param profile - GitHub user profile
   * @param done - Passport callback
   */
  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: (error: Error | null, user?: unknown) => void,
  ): Promise<void> {
    try {
      const { id, displayName, username, emails, photos } = profile;

      // GitHub may return emails in different formats
      const email = emails?.[0]?.value;
      if (!email) {
        return done(
          new Error(
            'No email found in GitHub profile. Please ensure your email is public or verified on GitHub.',
          ),
        );
      }

      const user = await this.authService.validateOAuthUser(
        {
          providerId: id,
          email,
          name: displayName || username || 'GitHub User',
          avatar: photos?.[0]?.value || null,
        },
        AuthProvider.GITHUB,
      );

      done(null, user);
    } catch (error) {
      done(error instanceof Error ? error : new Error('Unknown error'));
    }
  }
}
