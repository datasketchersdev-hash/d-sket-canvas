import { Button } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';

export function AuthOptionsStatus({ message, retry }: { message: string; retry?: () => void }) {
  const { t } = useTranslation('common');

  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-[var(--color-text-secondary)]">{message}</p>
      {retry && <Button type="button" variant="outline" onClick={retry}>{t('retry')}</Button>}
    </div>
  );
}
