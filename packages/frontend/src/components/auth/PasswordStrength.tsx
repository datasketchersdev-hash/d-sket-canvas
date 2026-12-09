/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
import { useMemo } from 'react';

import { cn } from '@/lib/utils';
import type { PasswordStrength, PasswordStrengthResult } from '@/types';

interface PasswordStrengthIndicatorProps {
  password: string;
  className?: string;
}

/**
 * Calculate password strength
 */
export function calculatePasswordStrength(password: string): PasswordStrengthResult {
  const feedback: string[] = [];
  let score = 0;

  if (!password) {
    return { strength: 'weak', score: 0, feedback: ['Enter a password'] };
  }

  // Length check
  if (password.length < 8) {
    feedback.push('At least 8 characters required');
  } else {
    score += 1;
    if (password.length >= 12) {
      score += 1;
    }
  }

  // Uppercase check
  if (!/[A-Z]/.test(password)) {
    feedback.push('Add uppercase letters');
  } else {
    score += 1;
  }

  // Lowercase check
  if (!/[a-z]/.test(password)) {
    feedback.push('Add lowercase letters');
  } else {
    score += 1;
  }

  // Number check
  if (!/\d/.test(password)) {
    feedback.push('Add numbers');
  } else {
    score += 1;
  }

  // Special character check
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    feedback.push('Add special characters');
  } else {
    score += 1;
  }

  // Common patterns check
  const commonPatterns = [
    /^123/,
    /abc/i,
    /password/i,
    /qwerty/i,
    /admin/i,
    /(.)\1{2,}/, // Repeated characters
  ];

  const hasCommonPattern = commonPatterns.some((pattern) => pattern.test(password));
  if (hasCommonPattern) {
    score = Math.max(0, score - 2);
    feedback.push('Avoid common patterns');
  }

  // Determine strength level
  let strength: PasswordStrength;
  if (score <= 2) {
    strength = 'weak';
  } else if (score <= 3) {
    strength = 'fair';
  } else if (score <= 4) {
    strength = 'good';
  } else {
    strength = 'strong';
  }

  // If strong, clear feedback
  if (strength === 'strong' && feedback.length > 0) {
    feedback.length = 0;
  }

  return { strength, score, feedback };
}

/**
 * Get strength color class
 */
function getStrengthColor(strength: PasswordStrength): string {
  switch (strength) {
    case 'weak':
      return 'bg-error-500';
    case 'fair':
      return 'bg-warning-500';
    case 'good':
      return 'bg-info-500';
    case 'strong':
      return 'bg-success-500';
    default:
      return 'bg-[var(--color-border)]';
  }
}

/**
 * Get strength text
 */
function getStrengthText(strength: PasswordStrength): string {
  switch (strength) {
    case 'weak':
      return 'Weak';
    case 'fair':
      return 'Fair';
    case 'good':
      return 'Good';
    case 'strong':
      return 'Strong';
    default:
      return '';
  }
}

/**
 * Password strength indicator component
 *
 * @example
 * ```tsx
 * <PasswordStrengthIndicator password={password} />
 * ```
 */
export function PasswordStrengthIndicator({
  password,
  className,
}: PasswordStrengthIndicatorProps) {
  const { strength, feedback } = useMemo(
    () => calculatePasswordStrength(password),
    [password]
  );

  if (!password) {
    return null;
  }

  const strengthWidth = {
    weak: '25%',
    fair: '50%',
    good: '75%',
    strong: '100%',
  }[strength];

  return (
    <div className={cn('space-y-2', className)}>
      {/* Strength bar */}
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded-full bg-[var(--color-border)]">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-300',
              getStrengthColor(strength)
            )}
            style={{ width: strengthWidth }}
          />
        </div>
        <span
          className={cn(
            'text-xs font-medium',
            strength === 'weak' && 'text-error-500',
            strength === 'fair' && 'text-warning-500',
            strength === 'good' && 'text-info-500',
            strength === 'strong' && 'text-success-500'
          )}
        >
          {getStrengthText(strength)}
        </span>
      </div>

      {/* Feedback */}
      {feedback.length > 0 && (
        <ul className="space-y-0.5 text-xs text-[var(--color-text-secondary)]">
          {feedback.map((item, index) => (
            <li key={index} className="flex items-center gap-1.5">
              <span className="h-1 w-1 rounded-full bg-[var(--color-text-tertiary)]" />
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default PasswordStrengthIndicator;
