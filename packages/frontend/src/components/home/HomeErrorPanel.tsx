/**
 * HomeErrorPanel — 캔버스 목록 로드 실패 패널
 */

import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';

interface HomeErrorPanelProps {
  onRetry: () => void;
}

export function HomeErrorPanel({ onRetry }: HomeErrorPanelProps) {
  const { t } = useTranslation('common');

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-error-500/50 bg-error-500/5 p-8 text-center">
      <AlertCircle className="h-8 w-8 text-error-500 mb-2" />
      <p className="text-sm text-error-600 dark:text-error-400">
        {t('error.failedToLoad')}
      </p>
      <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  );
}
