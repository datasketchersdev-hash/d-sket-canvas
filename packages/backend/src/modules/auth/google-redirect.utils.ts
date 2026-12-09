/** OAuth returns only to the configured frontend, never a request Host/Origin. */
import { ConfigService } from '@nestjs/config';

export function googleOAuthConfigured(config: ConfigService): boolean {
  return Boolean(config.get<string>('oauth.google.clientId') && config.get<string>('oauth.google.clientSecret'));
}

export function googleTermsVersion(config: ConfigService): string {
  return config.get<string>('CANVAS_GOOGLE_TERMS_VERSION')?.trim() || '2026-12-08';
}

export function emailSignupEnabled(config: ConfigService): boolean {
  return config.get<string>('CANVAS_EMAIL_SIGNUP_ENABLED') !== 'false';
}

export function emailLoginEnabled(config: ConfigService): boolean {
  return config.get<string>('CANVAS_EMAIL_LOGIN_ENABLED') !== 'false';
}

export function googleOAuthRedirect(frontendUrl: string, success: boolean, attempt?: string): string {
  const redirect = new URL('/auth/callback/google', frontendUrl);
  if (attempt) {
    redirect.searchParams.set('complete', attempt);
  } else if (success) {
    redirect.searchParams.set('success', 'true');
  } else {
    redirect.searchParams.set('error', 'oauth_failed');
    redirect.searchParams.set(
      'error_description',
      'Google sign-in was cancelled or could not be completed. Please try again.',
    );
  }
  return redirect.toString();
}
