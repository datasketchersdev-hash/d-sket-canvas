import { useTranslation } from 'react-i18next';
import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFeatureSection } from '@/hooks/useFeatureSection';

export function FeatureSection() {
  const { t } = useTranslation('landing');
  const vm = useFeatureSection();

  return (
    <section className="py-24 px-6">
      <div className="mx-auto max-w-6xl">
        {/* Section header */}
        <div className="mb-12 text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1 text-xs text-[var(--color-text-secondary)]">
            <Zap className="h-3 w-3 text-warning-500" />
            {t('features.badge')}
          </div>
          <h2 className="text-3xl font-bold text-[var(--color-text-primary)]">
            {t('features.title')}
          </h2>
          <p className="mt-3 text-[var(--color-text-secondary)]">
            {t('features.subtitle')}
          </p>
        </div>

        {/* Feature cards */}
        <div ref={vm.ref} className="grid gap-6 sm:grid-cols-3">
          {vm.features.map(({ icon: Icon, color, title, desc, tags }, i) => (
            /* Reveal wrapper — staggered */
            <div
              key={title}
              className={cn(
                'transition-all duration-700',
                vm.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
              )}
              style={{ transitionDelay: vm.itemDelay(i) }}
            >
              {/* Card — separate transition for hover */}
              <div className="group h-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary-500/30 hover:shadow-lg">
                {/* Icon */}
                <div
                  className={cn(
                    'mb-4 flex h-11 w-11 items-center justify-center rounded-xl',
                    color === 'ai' ? 'shadow-glow-ai' : '',
                  )}
                  style={{ background: vm.iconWrapperBackground(color) }}
                >
                  <Icon className={cn('h-5 w-5', vm.iconColorClass(color))} />
                </div>

                <h3 className="mb-2 text-base font-semibold text-[var(--color-text-primary)] [word-break:keep-all]">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--color-text-secondary)] [word-break:keep-all]">
                  {desc}
                </p>

                {/* Feature tags */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-[var(--color-border)] bg-[var(--color-background-secondary)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
