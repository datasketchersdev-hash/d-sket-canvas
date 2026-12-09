import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';

interface SocialLoginButtonsProps {
  /**
   * Whether the buttons are disabled
   */
  disabled?: boolean;
  /**
   * Orientation of the buttons
   */
  orientation?: 'horizontal' | 'vertical';
  /**
   * Additional class name
   */
  className?: string;
  /**
   * Label separating the social options from an email form below
   */
  emailDividerLabel?: string;
  primary?: boolean;
}

/**
 * Google icon SVG
 */
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

/**
 * Social login buttons component
 *
 * @example
 * ```tsx
 * <SocialLoginButtons />
 * <SocialLoginButtons orientation="vertical" />
 * ```
 */
export function SocialLoginButtons({
  disabled = false,
  orientation = 'vertical',
  className,
  emailDividerLabel,
  primary = false,
}: SocialLoginButtonsProps) {
  const { t } = useTranslation('auth');
  // GitHub OAuth disabled by CEO decision — only Google login exposed
  const { loginWithGoogle, isLoading } = useAuthVM();
  const [googleError, setGoogleError] = useState(false);
  if (import.meta.env.VITE_CANVAS_GOOGLE_OAUTH_ENABLED === 'false') return null;

  const isDisabled = disabled || isLoading;

  const handleGoogleLogin = () => {
    try {
      loginWithGoogle();
    } catch {
      setGoogleError(true);
    }
  };

  return (
    <div className={className}>
      <div className={`flex ${orientation === 'horizontal' ? 'flex-row gap-3' : 'flex-col gap-2'}`}>
        <Button
          type="button"
          variant={primary ? 'primary' : 'outline'}
          size="md"
          className="w-full justify-center gap-2"
          onClick={handleGoogleLogin}
          disabled={isDisabled}
          data-testid="login-google-btn"
        >
          <GoogleIcon className="h-5 w-5" />
          <span>{t('social.continueWithGoogle')}</span>
        </Button>
        {googleError && (
          <p role="alert" className="text-xs text-[var(--color-text-secondary)] text-center">
            {t('social.googleFallback')}
          </p>
        )}
      </div>
      {emailDividerLabel && (
        <div className="relative mt-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[var(--color-border)]" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-[var(--color-surface)] px-2 text-[var(--color-text-tertiary)]">
              {emailDividerLabel}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default SocialLoginButtons;
