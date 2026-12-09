import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { LoginForm, SocialLoginButtons } from '@/components/auth';
import { AuthOptionsStatus } from '@/components/auth/AuthOptionsStatus';
import { LegalLinks } from '@/components/auth/LegalLinks';
import { useAuthStore } from '@/store/authStore';
import { usePostLoginRedirect } from '@/hooks/usePostLoginRedirect';
import { useBackendRetry } from '@/hooks/useBackendRetry';
import { useAuthEntry } from '@/hooks/useAuthEntry';

/**
 * Login page component
 */
export default function Login() {
  const { t } = useTranslation('auth');
  const { isAuthenticated } = useAuthStore();
  const redirect = usePostLoginRedirect();
  const { backendUnavailable } = useBackendRetry();
  const { googleEnabled, emailLoginEnabled, isPending, optionsUnavailable, retryOptions } = useAuthEntry();

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) redirect();
  }, [isAuthenticated, redirect]);

  const handleLoginSuccess = () => redirect();

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        {/* Logo and title */}
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center gap-2" aria-label={t('common:nav.home')}>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-ai">
              <span className="text-xl font-bold text-white" aria-hidden="true">D</span>
            </div>
          </Link>
          <h1 className="mt-6 text-2xl font-semibold text-[var(--color-text-primary)]">
            {t('login.title')}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            {t('login.subtitle')}
          </p>
        </div>

        {/* Backend unavailable – auto-retry, theme-aligned message */}
        {backendUnavailable && (
          <div className="mb-6 rounded-xl border border-[var(--color-border)] bg-[var(--color-background-secondary)] p-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-[var(--color-warning-500)]" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('login.backendUnavailable')}
                </p>
                <p className="mt-0.5 text-sm text-[var(--color-text-secondary)]">
                  {t('login.backendRetrying')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Login card */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-6">
          <LegalLinks />
          {googleEnabled && <SocialLoginButtons className={emailLoginEnabled ? 'mb-6' : undefined} primary />}
          {isPending ? (
            <AuthOptionsStatus message={t('google.optionsLoading')} />
          ) : emailLoginEnabled ? (
            googleEnabled ? (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-[var(--color-text-secondary)]">
                  {t('google.emailSignIn')}
                </summary>
                <div className="mt-4"><LoginForm onSuccess={handleLoginSuccess} /></div>
              </details>
            ) : <LoginForm onSuccess={handleLoginSuccess} />
          ) : !googleEnabled ? (
            <AuthOptionsStatus
              message={t('google.loginUnavailable')}
              retry={optionsUnavailable ? () => void retryOptions() : undefined}
            />
          ) : null}
        </div>

        {/* Sign up link */}
        <p className="mt-6 text-center text-sm text-[var(--color-text-secondary)]">
          {t('login.noAccount')}{' '}
          <Link
            to="/auth/register"
            className="font-medium text-primary-500 hover:text-primary-600 hover:underline"
          >
            {t('login.signUp')}
          </Link>
        </p>
      </div>
    </div>
  );
}
