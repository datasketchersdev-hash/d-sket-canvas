import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { RegisterForm, SocialLoginButtons } from '@/components/auth';
import { AuthOptionsStatus } from '@/components/auth/AuthOptionsStatus';
import { LegalLinks } from '@/components/auth/LegalLinks';
import { useAuthStore } from '@/store/authStore';
import { usePostLoginRedirect } from '@/hooks/usePostLoginRedirect';
import { useAuthEntry } from '@/hooks/useAuthEntry';

/**
 * Register page component
 */
export default function Register() {
  const { t } = useTranslation('auth');
  const { isAuthenticated } = useAuthStore();
  const redirect = usePostLoginRedirect();
  const { googleEnabled, emailSignupEnabled, isPending, optionsUnavailable, retryOptions } = useAuthEntry();

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) redirect();
  }, [isAuthenticated, redirect]);

  const handleRegisterSuccess = () => redirect();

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
            {t('register.title')}
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            {t('register.subtitle')}
          </p>
        </div>

        {/* Register card */}
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-6">
          <LegalLinks signup />
          {googleEnabled && <SocialLoginButtons className={emailSignupEnabled ? 'mb-6' : undefined} primary />}
          {isPending ? (
            <AuthOptionsStatus message={t('google.optionsLoading')} />
          ) : emailSignupEnabled ? (
            <RegisterForm onSuccess={handleRegisterSuccess} />
          ) : !googleEnabled ? (
            <AuthOptionsStatus
              message={t('google.signupUnavailable')}
              retry={optionsUnavailable ? () => void retryOptions() : undefined}
            />
          ) : null}
        </div>

        {/* Sign in link */}
        <p className="mt-6 text-center text-sm text-[var(--color-text-secondary)]">
          {t('register.hasAccount')}{' '}
          <Link
            to="/auth/login"
            className="font-medium text-primary-500 hover:text-primary-600 hover:underline"
          >
            {t('register.signIn')}
          </Link>
        </p>
      </div>
    </div>
  );
}
