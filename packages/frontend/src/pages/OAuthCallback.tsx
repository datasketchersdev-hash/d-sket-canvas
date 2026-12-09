import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';

import { Button, Input, Label } from '@d-sket/design-system';
import { LegalLinks } from '@/components/auth/LegalLinks';
import { Spinner } from '@/components/common/Loaders';
import { useOAuthFlow } from '@/hooks/useOAuthFlow';

/**
 * OAuth callback page component
 * Handles the redirect from OAuth providers (Google, GitHub)
 */
export default function OAuthCallback() {
  const { t } = useTranslation('common');
  const { t: authT } = useTranslation('auth');
  const navigate = useNavigate();

  // #661: Set document title for accessibility
  useEffect(() => {
    document.title = `${t('oauth.processing', 'Authenticating...')} — D-Sket Canvas`;
  }, [t]);

  const { isLoading, error, pendingGoogleAuth, completingGoogleAuth, completionError, finishGoogle } = useOAuthFlow();
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [password, setPassword] = useState('');

  // Error state
  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-error-100 dark:bg-error-500/20">
            <AlertCircle className="h-6 w-6 text-error-500" />
          </div>
          <h1 className="mb-2 text-xl font-semibold text-[var(--color-text-primary)]">
            {t('oauth.authFailed')}
          </h1>
          <p className="mb-6 text-sm text-[var(--color-text-secondary)]">{error}</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button
              variant="primary"
              onClick={() => navigate('/auth/login', { replace: true })}
            >
              {t('oauth.tryAgain')}
            </Button>
            <Button variant="outline" onClick={() => navigate('/', { replace: true })}>
              {t('oauth.goHome')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (pendingGoogleAuth) {
    const isSignup = pendingGoogleAuth.mode === 'signup';
    const ready = isSignup ? acceptTerms : password.length > 0;
    return (
      <main className="flex min-h-dvh items-center justify-center px-4 py-12">
        <form className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] p-6"
          onSubmit={(event) => { event.preventDefault(); if (ready) void finishGoogle(password); }}>
          <h1 className="text-xl font-semibold">{authT(isSignup ? 'google.finishSignup' : 'google.linkAccount')}</h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {authT(isSignup ? 'google.finishSignupDesc' : 'google.linkAccountDesc')}
          </p>
          {isSignup ? (
            <>
              <LegalLinks />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} />
                {authT('google.acceptTerms')}
              </label>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="google-existing-password">{authT('login.passwordLabel')}</Label>
              <Input id="google-existing-password" type="password" value={password} maxLength={100}
                autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} />
            </div>
          )}
          {completionError && <p role="alert" className="text-sm text-[var(--color-text-secondary)]">{completionError}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={!ready} isLoading={completingGoogleAuth}>
            {authT(isSignup ? 'google.finishSignup' : 'google.linkAccount')}
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => navigate('/auth/login', { replace: true })}>
            {authT('register.signIn')}
          </Button>
        </form>
      </main>
    );
  }

  // Loading state
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="flex flex-col items-center gap-4">
        <Spinner size="xl" />
        <p className="text-sm text-[var(--color-text-secondary)]">
          {isLoading ? t('oauth.completingSignIn') : t('oauth.processing')}
        </p>
      </div>
    </div>
  );
}
