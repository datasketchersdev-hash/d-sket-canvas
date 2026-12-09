import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { useStickyCtaBanner } from '@/hooks/useStickyCtaBanner';

export function StickyCtaBanner() {
  const { t } = useTranslation('landing');
  const { visible } = useStickyCtaBanner();

  if (!visible) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 z-50 border-t border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur-sm py-3 px-4 sm:hidden">
      <Button variant="ai" size="sm" className="w-full gap-2" asChild>
        <Link to="/auth/register">
          {t('mobileCta.startFree')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}
