import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Mail, Lock, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { Button, Input, Label } from '@d-sket/design-system';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { cn } from '@/lib/utils';

function getDevLoginDefaults() {
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_LOGIN_PREFILL === 'true') {
    return {
      email: import.meta.env.VITE_DEV_USER_EMAIL ?? '',
      password: import.meta.env.VITE_DEV_USER_PASSWORD ?? '',
    };
  }

  return {
    email: '',
    password: '',
  };
}

type LoginFormData = {
  email: string;
  password: string;
};

interface LoginFormProps {
  /**
   * Callback when login is successful
   */
  onSuccess?: () => void;
  /**
   * Additional class name
   */
  className?: string;
}

/**
 * Login form component
 *
 * @example
 * ```tsx
 * <LoginForm onSuccess={() => navigate('/dashboard')} />
 * ```
 */
export function LoginForm({ onSuccess, className }: LoginFormProps) {
  const { t } = useTranslation('auth');
  const [showPassword, setShowPassword] = useState(false);
  const { login, isLoading, error, clearError } = useAuthVM();

  const loginSchema = z.object({
    email: z
      .string()
      .min(1, t('validation.emailRequired'))
      .email(t('validation.emailInvalid')),
    password: z
      .string()
      .min(1, t('validation.passwordRequired'))
      .min(6, t('validation.passwordMinLength', { count: 6 })),
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: getDevLoginDefaults(),
  });

  const onSubmit = async (data: LoginFormData) => {
    clearError();

    try {
      await login(data.email, data.password);
      onSuccess?.();
    } catch {
      // Error is handled by the store
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className={cn('space-y-4', className)}
      noValidate
    >
      {/* Error alert */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-error-500/30 bg-error-50 p-3 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-500" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Email field */}
      <div className="space-y-1.5">
        <Label htmlFor="email" required>
          {t('login.emailLabel')}
        </Label>
        <Input
          id="email"
          type="email"
          placeholder={t('login.emailPlaceholder')}
          autoComplete="email"
          leftElement={<Mail className="h-4 w-4" />}
          error={errors.email?.message}
          disabled={isLoading}
          data-testid="login-email-input"
          {...register('email')}
        />
      </div>

      {/* Password field */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password" required>
            {t('login.passwordLabel')}
          </Label>
          <Link
            to="/auth/forgot-password"
            className="text-xs text-primary-500 hover:text-primary-600 hover:underline"
          >
            {t('login.forgotPassword')}
          </Link>
        </div>
        <Input
          id="password"
          type={showPassword ? 'text' : 'password'}
          placeholder={t('login.passwordPlaceholder')}
          autoComplete="current-password"
          leftElement={<Lock className="h-4 w-4" />}
          data-testid="login-password-input"
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="hover:text-[var(--color-text-primary)]"
              tabIndex={-1}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          }
          error={errors.password?.message}
          disabled={isLoading}
          {...register('password')}
        />
      </div>

      {/* Submit button */}
      <Button
        type="submit"
        variant="primary"
        size="md"
        className="w-full"
        isLoading={isLoading}
        data-testid="login-submit-btn"
      >
        {t('login.submit')}
      </Button>
    </form>
  );
}

export default LoginForm;
