/**
 * FeedbackToast — inline success/error feedback banner
 *
 * Keeps save feedback next to the settings action.
 */

import { memo } from 'react';
import { ToastCard } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';

export interface FeedbackToastProps {
  success?: boolean;
  error?: string | null;
  successMessage?: string;
  onDismiss?: () => void;
  className?: string;
}

export const FeedbackToast = memo(function FeedbackToast({
  success,
  error,
  successMessage,
  onDismiss,
  className,
}: FeedbackToastProps) {
  const { t } = useTranslation('common');
  if (!success && !error) return null;

  return (
    <ToastCard
      title={success ? successMessage : error}
      variant={success ? 'success' : 'error'}
      role={success ? 'status' : 'alert'}
      closeLabel={t('close')}
      onClose={onDismiss}
      className={className}
    />
  );
});

export default FeedbackToast;
