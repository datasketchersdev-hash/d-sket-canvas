import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useScrollReveal } from '@/hooks/useScrollReveal';

export function CtaSection() {
  const { t } = useTranslation('landing');
  const { ref, visible } = useScrollReveal(0.1);

  return (
    <section className="px-6 py-24">
      {/* a11y: gradient 어두운 톤 (대비 ≥ 6.5:1 vs white) */}
      <div
        ref={ref}
        className={cn(
          'mx-auto max-w-4xl overflow-hidden rounded-2xl px-6 py-12 text-center sm:p-14',
          'transition-all duration-700',
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.96]',
        )}
        style={{ background: 'var(--gradient-cta)' }}
      >
        <h2 className="text-3xl font-bold text-white sm:text-4xl [word-break:keep-all]">
          {t('cta.title')}
        </h2>
        <p className="mt-3 text-white/90 [word-break:keep-all]">
          {t('cta.subtitle')}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Button
            variant="outline"
            size="lg"
            asChild
            className="border-white/60 text-white hover:bg-white/10"
          >
            <Link to="/auth/register" className="flex items-center gap-2 whitespace-nowrap">
              {t('cta.button')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {/* a11y: white/80 = 5.6:1 WCAG AA 통과 */}
        <p className="mt-4 text-xs text-white/80">
          {t('cta.trustNote')}
        </p>
      </div>
    </section>
  );
}
