/**
 * UploadToast — #869
 *
 * Multi-file upload progress toast extracted from EditorDialogLayer.
 * Shows uploading progress bar, completion, or error state.
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ToastCard } from '@d-sket/design-system';

export interface UploadToastData {
  status: 'uploading' | 'complete' | 'error';
  current: number;
  total: number;
  progress: number;
  error?: string;
}

interface UploadToastProps {
  toast: UploadToastData;
}

export const UploadToast = memo(function UploadToast({ toast }: UploadToastProps) {
  const { t } = useTranslation('editor');

  if (toast.status === 'error') {
    return <ToastCard title={t('upload.error', { message: toast.error })} variant="error" role="alert" />;
  }

  if (toast.status === 'complete') {
    return <ToastCard title={t('upload.complete', { total: toast.total })} variant="success" role="status" />;
  }

  const title = t('upload.uploading', { current: toast.current, total: toast.total });

  return (
    <ToastCard
      title={title}
      role="status"
      leadingIcon={<Loader2 className="h-5 w-5 animate-spin text-primary-500 motion-reduce:animate-none" aria-hidden="true" />}
    >
      <div
        role="progressbar"
        aria-label={title}
        aria-valuenow={toast.progress}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-hover)]"
      >
        <div
          className="h-full rounded-full bg-primary-500 transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${toast.progress}%` }}
        />
      </div>
    </ToastCard>
  );
});
