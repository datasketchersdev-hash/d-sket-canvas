/**
 * Loader Components
 * Sprint 10: Loading fallback components for code splitting
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

/**
 * PageLoader - Full page loading state
 * Used as Suspense fallback for lazy-loaded pages
 */
export const PageLoader = memo(function PageLoader({
  message,
  className,
}: {
  message?: string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn(
        'flex h-screen w-full items-center justify-center',
        'bg-[var(--color-background)]',
        className
      )}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--color-border)] border-t-[var(--color-primary-500)]" />
        <p className="text-sm text-[var(--color-text-secondary)]">{message ?? t('loading')}</p>
      </div>
    </div>
  );
});

/**
 * ComponentLoader - Inline loading state for components
 * Used as Suspense fallback for lazy-loaded components
 */
export const ComponentLoader = memo(function ComponentLoader({
  size = 'md',
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClasses = {
    sm: 'h-4 w-4 border-2',
    md: 'h-6 w-6 border-2',
    lg: 'h-8 w-8 border-3',
  };

  return (
    <div className={cn('flex items-center justify-center p-4', className)}>
      <div
        className={cn(
          'animate-spin rounded-full border-[var(--color-border)] border-t-[var(--color-primary-500)]',
          sizeClasses[size]
        )}
      />
    </div>
  );
});

/**
 * SkeletonLoader - Placeholder content while loading
 */
export const SkeletonLoader = memo(function SkeletonLoader({
  width,
  height,
  rounded = 'md',
  className,
}: {
  width?: string | number;
  height?: string | number;
  rounded?: 'none' | 'sm' | 'md' | 'lg' | 'full';
  className?: string;
}) {
  const roundedClasses = {
    none: 'rounded-none',
    sm: 'rounded-sm',
    md: 'rounded-md',
    lg: 'rounded-lg',
    full: 'rounded-full',
  };

  return (
    <div
      className={cn(
        'animate-pulse bg-[var(--color-border)]',
        roundedClasses[rounded],
        className
      )}
      style={{
        width: width ?? '100%',
        height: height ?? '1rem',
      }}
    />
  );
});

/**
 * SkeletonText - Text placeholder
 */
export const SkeletonText = memo(function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonLoader
          key={i}
          height={12}
          width={i === lines - 1 ? '75%' : '100%'}
        />
      ))}
    </div>
  );
});

/**
 * SkeletonCard - Card placeholder
 */
export const SkeletonCard = memo(function SkeletonCard({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border border-[var(--color-border)] p-4 space-y-3',
        className
      )}
    >
      <SkeletonLoader height={20} width="60%" />
      <SkeletonText lines={2} />
      <div className="flex gap-2">
        <SkeletonLoader height={32} width={80} rounded="full" />
        <SkeletonLoader height={32} width={80} rounded="full" />
      </div>
    </div>
  );
});

/**
 * SkeletonAvatar - Avatar placeholder
 */
export const SkeletonAvatar = memo(function SkeletonAvatar({
  size = 40,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <SkeletonLoader
      width={size}
      height={size}
      rounded="full"
      className={className}
    />
  );
});

/**
 * SkeletonList - List placeholder
 */
export const SkeletonList = memo(function SkeletonList({
  items = 5,
  className,
}: {
  items?: number;
  className?: string;
}) {
  return (
    <div className={cn('space-y-3', className)}>
      {Array.from({ length: items }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <SkeletonAvatar size={36} />
          <div className="flex-1 space-y-1">
            <SkeletonLoader height={14} width="40%" />
            <SkeletonLoader height={12} width="60%" />
          </div>
        </div>
      ))}
    </div>
  );
});

/**
 * CanvasLoaderText - i18n text for CanvasLoader (inner component to use hooks)
 */
const CanvasLoaderText = memo(function CanvasLoaderText() {
  const { t } = useTranslation('common');
  return (
    <>
      <p className="font-medium text-[var(--color-text-primary)]">
        {t('canvasLoader.loading')}
      </p>
      <p className="text-sm text-[var(--color-text-tertiary)]">
        {t('canvasLoader.preparing')}
      </p>
    </>
  );
});

/**
 * CanvasLoader - Loading state for the canvas editor
 */
export const CanvasLoader = memo(function CanvasLoader({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex h-full w-full items-center justify-center',
        'bg-[var(--color-background)]',
        className
      )}
    >
      <div className="flex flex-col items-center gap-6">
        {/* Canvas icon animation */}
        <div className="relative">
          <div className="h-16 w-16 rounded-lg border-2 border-[var(--color-border)] bg-[var(--color-surface)]" />
          <div className="absolute -right-1 -top-1 h-4 w-4 animate-bounce rounded-full bg-[var(--color-primary-500)]" />
          <div
            className="absolute -bottom-1 -left-1 h-3 w-3 animate-bounce rounded-full bg-[var(--color-primary-500)]"
            style={{ animationDelay: '150ms' }}
          />
        </div>
        <div className="text-center">
          <CanvasLoaderText />
        </div>
      </div>
    </div>
  );
});

/**
 * Spinner — Low-level spinning indicator primitive.
 *
 * Use this instead of ad-hoc `div.animate-spin.rounded-full` inline patterns.
 *
 * @example
 * ```tsx
 * <Spinner />                           // md, primary
 * <Spinner size="xl" />                 // page-level loading
 * <Spinner size="xs" variant="error" /> // error-tinted micro spinner
 * ```
 */
export const Spinner = memo(function Spinner({
  size = 'md',
  variant = 'primary',
  className,
}: {
  /**
   * xs → h-4 w-4 border-2
   * sm → h-5 w-5 border-2
   * md → h-6 w-6 border-2 (default)
   * lg → h-8 w-8 border-4
   * xl → h-10 w-10 border-4
   */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** primary (default) | error */
  variant?: 'primary' | 'error';
  className?: string;
}) {
  const sizeClasses = {
    xs: 'h-4 w-4 border-2',
    sm: 'h-5 w-5 border-2',
    md: 'h-6 w-6 border-2',
    lg: 'h-8 w-8 border-4',
    xl: 'h-10 w-10 border-4',
  };

  const variantClasses = {
    primary: 'border-primary-200 border-t-primary-500',
    error: 'border-error-200 border-t-error-500',
  };

  return (
    <div
      className={cn(
        'animate-spin rounded-full',
        sizeClasses[size],
        variantClasses[variant],
        className
      )}
    />
  );
});

/**
 * InlineLoader - Small inline loading indicator
 */
export const InlineLoader = memo(function InlineLoader({
  className,
}: {
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent',
        className
      )}
    />
  );
});

/**
 * ButtonLoader - Loading state for buttons
 */
export const ButtonLoader = memo(function ButtonLoader({
  className,
}: {
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <span className={cn('flex items-center gap-2', className)}>
      <InlineLoader />
      <span>{t('loading')}</span>
    </span>
  );
});

export default {
  PageLoader,
  ComponentLoader,
  Spinner,
  SkeletonLoader,
  SkeletonText,
  SkeletonCard,
  SkeletonAvatar,
  SkeletonList,
  CanvasLoader,
  InlineLoader,
  ButtonLoader,
};
