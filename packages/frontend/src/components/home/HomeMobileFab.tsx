/**
 * HomeMobileFab — 모바일 플로팅 액션 버튼 (새 캔버스)
 */

import { buttonVariants } from '@d-sket/design-system';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface HomeMobileFabProps {
  onClick: () => void;
  disabled: boolean;
  isPending: boolean;
}

export function HomeMobileFab({ onClick, disabled, isPending }: HomeMobileFabProps) {
  const { t } = useTranslation('home');

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={isPending ? t('actions.creating') : t('actions.newCanvas')}
      className={cn(
        buttonVariants({ size: 'icon-lg' }),
        'fixed bottom-6 right-6 z-30 h-14 w-14 rounded-full shadow-xl active:scale-95 sm:hidden [&_svg]:size-6',
      )}
    >
      <Plus />
    </button>
  );
}
