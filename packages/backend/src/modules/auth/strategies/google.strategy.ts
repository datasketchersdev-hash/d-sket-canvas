import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-google-oauth20';
import type { OAuthUserProfile } from '../auth.service';

export interface VerifiedGoogleIdentity {
  googleIdentity: OAuthUserProfile;
}

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(config: ConfigService) {
    super({
      clientID: config.get<string>('oauth.google.clientId'),
      clientSecret: config.get<string>('oauth.google.clientSecret'),
      callbackURL: config.get<string>('oauth.google.callbackUrl'),
      scope: ['openid', 'email', 'profile'],
    });
  }

  validate(_accessToken: string, _refreshToken: string, profile: Profile): VerifiedGoogleIdentity {
    const email = profile.emails?.[0];
    if (!profile.id || profile.id.length > 255 || !email?.value.trim() || email.value.length > 255 || email.verified !== true) {
      throw new UnauthorizedException('Google identity did not include a verified email');
    }
    return {
      googleIdentity: {
        providerId: profile.id,
        email: email.value.trim().toLowerCase(),
        name: (profile.displayName || 'Google 사용자').slice(0, 100),
        avatar: profile.photos?.[0]?.value || null,
        locale: profile._json?.locale,
      },
    };
  }
}
