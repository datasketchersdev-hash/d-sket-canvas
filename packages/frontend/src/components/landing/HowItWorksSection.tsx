import { GitBranch } from 'lucide-react';

import { useHowItWorksSection } from '@/hooks/useHowItWorksSection';

export function HowItWorksSection() {
  const vm = useHowItWorksSection();
  const { t, cn } = vm;

  return (
    <section className="py-24 px-6" style={{ backgroundColor: 'var(--color-surface)', opacity: 0.97 }}>
      <div className="mx-auto max-w-6xl">
        {/* Section header */}
        <div className="mb-16 text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1 text-xs text-[var(--color-text-secondary)]">
            <GitBranch className="h-3 w-3 text-primary-500" />
            {t('howItWorks.badge')}
          </div>
          <h2 className="text-3xl font-bold text-[var(--color-text-primary)] [word-break:keep-all]">
            {t('howItWorks.title')}
          </h2>
          <p className="mt-3 text-[var(--color-text-secondary)]">
            {t('howItWorks.subtitle')}
          </p>
        </div>

        {/* Steps grid */}
        <div ref={vm.ref} className="grid gap-10 sm:grid-cols-3 sm:gap-6">
          {vm.steps.map(({ num, Icon, color, title, desc, example }, i) => (
            <div
              key={num}
              className={cn(
                'flex flex-col gap-4 transition-all duration-700',
                vm.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10',
              )}
              style={{ transitionDelay: vm.visible ? `${vm.resolveStepDelayMs(i)}ms` : '0ms' }}
            >
              {/* Step number + icon row */}
              <div className="flex items-center gap-3">
                {/* Number badge */}
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
                  style={vm.resolveBadgeStyle(color)}
                >
                  {num}
                </div>
                {/* Icon */}
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-lg"
                  style={vm.resolveIconBgStyle(color)}
                >
                  <Icon className={cn('h-4 w-4', vm.resolveIconColorClass(color))} />
                </div>
              </div>

              {/* Text */}
              <div>
                <h3 className="mb-1.5 text-lg font-semibold text-[var(--color-text-primary)] [word-break:keep-all]">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--color-text-secondary)] [word-break:keep-all]">
                  {desc}
                </p>
              </div>

              {/* Example pill */}
              <div className="mt-auto pt-2">
                <span className="inline-block rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1.5 font-mono text-xs text-[var(--color-text-secondary)]">
                  {example}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
