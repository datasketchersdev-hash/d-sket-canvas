/**
 * ErrorBoundary Component
 * Catches React rendering errors and displays a fallback UI
 */

import { useCallback } from 'react';
import { ErrorBoundary as ReactErrorBoundary, type FallbackProps } from 'react-error-boundary';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { Button } from './Button';

// ============================================================================
// Fallback Component
// ============================================================================

interface ErrorFallbackProps extends FallbackProps {
  /** Show home link */
  showHomeLink?: boolean;
  /** Custom title */
  title?: string;
}

function ErrorFallback({
  error,
  resetErrorBoundary,
  showHomeLink = true,
  title,
}: ErrorFallbackProps) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const displayTitle = title ?? t('error.somethingWentWrong');

  const handleGoHome = useCallback(() => {
    navigate('/');
  }, [navigate]);

  return (
    <div className="flex h-full min-h-[300px] w-full items-center justify-center bg-[var(--color-background)] p-8">
      <div className="flex max-w-md flex-col items-center gap-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-error-50 dark:bg-error-500/10">
          <AlertCircle className="h-8 w-8 text-error-500" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-semibold text-[var(--color-text-primary)]">
            {displayTitle}
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {error instanceof Error ? error.message : t('error.unexpected')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={resetErrorBoundary}>
            <RefreshCw className="h-4 w-4" />
            {t('editor:tryAgain')}
          </Button>
          {showHomeLink && (
            <Button variant="outline" onClick={handleGoHome}>
              <Home className="h-4 w-4" />
              {t('editor:goHome')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// ErrorBoundary Wrapper
// ============================================================================

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Show home link in fallback */
  showHomeLink?: boolean;
  /** Custom error title */
  title?: string;
  /** Called when error is reset */
  onReset?: () => void;
  /** Called when error is caught */
  onError?: (error: unknown, info: React.ErrorInfo) => void;
}

export function ErrorBoundary({
  children,
  showHomeLink = true,
  title,
  onReset,
  onError,
}: ErrorBoundaryProps) {
  return (
    <ReactErrorBoundary
      FallbackComponent={(props) => (
        <ErrorFallback {...props} showHomeLink={showHomeLink} title={title} />
      )}
      onReset={onReset}
      onError={onError}
    >
      {children}
    </ReactErrorBoundary>
  );
}

export default ErrorBoundary;
