import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Mail, Lock, User, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button, Input, Label } from '@d-sket/design-system';
import { PasswordStrengthIndicator } from './PasswordStrength';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { cn } from '@/lib/utils';

type RegisterFormData = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

interface RegisterFormProps {
  /**
   * Callback when registration is successful
   */
  onSuccess?: () => void;
  /**
   * Additional class name
   */
  className?: string;
}

/**
 * Register form component
 *
 * @example
 * ```tsx
 * <RegisterForm onSuccess={() => navigate('/dashboard')} />
 * ```
 */
export function RegisterForm({ onSuccess, className }: RegisterFormProps) {
  const { t } = useTranslation('auth');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const { register: registerUser, isLoading, error, clearError } = useAuthVM();

  const registerSchema = z
    .object({
      name: z
        .string()
        .min(1, t('validation.nameRequired'))
        .min(2, t('validation.nameMinLength', { count: 2 }))
        .max(100, t('validation.nameMaxLength', { count: 100 })),
      email: z
        .string()
        .min(1, t('validation.emailRequired'))
        .email(t('validation.emailInvalid')),
      password: z
        .string()
        .min(1, t('validation.passwordRequired'))
        .min(8, t('validation.passwordMinLength', { count: 8 }))
        .regex(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
          t('validation.passwordComplexity')
        ),
      confirmPassword: z.string().min(1, t('validation.confirmPasswordRequired')),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: t('validation.passwordMismatch'),
      path: ['confirmPassword'],
    });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const password = watch('password');

  const onSubmit = async (data: RegisterFormData) => {
    clearError();

    try {
      await registerUser(data.email, data.password, data.name);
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

      {/* Name field */}
      <div className="space-y-1.5">
        <Label htmlFor="name" required>
          {t('register.nameLabel')}
        </Label>
        <Input
          id="name"
          type="text"
          placeholder={t('register.namePlaceholder')}
          autoComplete="name"
          leftElement={<User className="h-4 w-4" />}
          error={errors.name?.message}
          disabled={isLoading}
          data-testid="register-name-input"
          {...register('name')}
        />
      </div>

      {/* Email field */}
      <div className="space-y-1.5">
        <Label htmlFor="email" required>
          {t('register.emailLabel')}
        </Label>
        <Input
          id="email"
          type="email"
          placeholder={t('register.emailPlaceholder')}
          autoComplete="email"
          leftElement={<Mail className="h-4 w-4" />}
          error={errors.email?.message}
          disabled={isLoading}
          data-testid="register-email-input"
          {...register('email')}
        />
      </div>

      {/* Password field */}
      <div className="space-y-1.5">
        <Label htmlFor="password" required>
          {t('register.passwordLabel')}
        </Label>
        <Input
          id="password"
          type={showPassword ? 'text' : 'password'}
          placeholder={t('register.passwordPlaceholder')}
          autoComplete="new-password"
          leftElement={<Lock className="h-4 w-4" />}
          data-testid="register-password-input"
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
        <PasswordStrengthIndicator password={password} />
      </div>

      {/* Confirm password field */}
      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword" required>
          {t('register.confirmPasswordLabel')}
        </Label>
        <Input
          id="confirmPassword"
          type={showConfirmPassword ? 'text' : 'password'}
          placeholder={t('register.confirmPasswordPlaceholder')}
          autoComplete="new-password"
          leftElement={<Lock className="h-4 w-4" />}
          data-testid="confirm-password-input"
          rightElement={
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="hover:text-[var(--color-text-primary)]"
              tabIndex={-1}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          }
          error={errors.confirmPassword?.message}
          disabled={isLoading}
          {...register('confirmPassword')}
        />
      </div>

      {/* Submit button */}
      <Button
        type="submit"
        variant="primary"
        size="md"
        className="w-full"
        isLoading={isLoading}
        data-testid="register-submit-btn"
      >
        {t('register.submit')}
      </Button>
    </form>
  );
}

export default RegisterForm;
