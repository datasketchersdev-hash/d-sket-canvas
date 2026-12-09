import { TrendingUp, Quote } from 'lucide-react';

import { useSocialProofSection } from '@/hooks/useSocialProofSection';

export function SocialProofSection() {
  const vm = useSocialProofSection();
  const { t, cn } = vm;

  return (
    <section className="py-24 px-6" style={{ backgroundColor: 'var(--color-surface)', opacity: 0.97 }}>
      <div className="mx-auto max-w-6xl">

        {/* Section header */}
        <div className="mb-16 text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-1 text-xs text-[var(--color-text-secondary)]">
            <TrendingUp className="h-3 w-3 text-success-500" />
            {t('socialProof.badge')}
          </div>
          <h2 className="text-3xl font-bold text-[var(--color-text-primary)] [word-break:keep-all]">
            {t('socialProof.title')}
          </h2>
          <p className="mt-3 text-[var(--color-text-secondary)] [word-break:keep-all]">
            {t('socialProof.subtitle')}
          </p>
        </div>

        {/* Stats counters */}
        <div
          ref={vm.ref}
          className={cn(
            'grid grid-cols-1 gap-6 sm:grid-cols-3 mb-16 transition-all duration-700',
            vm.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10',
          )}
        >
          {vm.stats.map((stat, i) => {
            const Icon = stat.Icon;
            return (
              <div
                key={stat.key}
                className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                style={{ transitionDelay: vm.visible ? `${vm.resolveStaggerDelayMs(i)}ms` : '0ms' }}
              >
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl"
                  style={{ background: `${stat.color}18` }}
                >
                  <Icon className="h-6 w-6" style={{ color: stat.color }} />
                </div>
                <div className="text-4xl font-bold text-[var(--color-text-primary)] tabular-nums">
                  {(vm.counts[i] ?? 0).toLocaleString()}{stat.suffix}
                </div>
                <div className="text-sm text-[var(--color-text-secondary)]">
                  {t(`socialProof.stats.${stat.key}`)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Trusted-by logo strip — hidden until real customer logos are available */}

        {/* Testimonials */}
        <div
          className={cn(
            'grid grid-cols-1 gap-6 sm:grid-cols-3 transition-all duration-700',
            vm.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10',
          )}
          style={{ transitionDelay: vm.visible ? `${vm.resolveTestimonialsDelayMs()}ms` : '0ms' }}
        >
          {vm.testimonials.map((item, i) => (
            <div
              key={i}
              className="relative flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
            >
              {/* Quote icon */}
              <Quote className="absolute right-4 top-4 h-8 w-8 text-[var(--color-border)] opacity-40" />

              {/* Stars */}
              <div className="mb-3 flex gap-0.5">
                {Array.from({ length: 5 }).map((_, j) => (
                  <span key={j} className="text-amber-400 text-xs">★</span>
                ))}
              </div>

              {/* Quote text */}
              <p className="flex-1 mb-6 text-sm leading-relaxed text-[var(--color-text-secondary)] [word-break:keep-all]">
                &ldquo;{item.quote}&rdquo;
              </p>

              {/* Author */}
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                  style={{ background: vm.resolveAvatarColor(i) }}
                >
                  {item.name?.[0] ?? '?'}
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">{item.name}</p>
                  <p className="text-xs text-[var(--color-text-tertiary)]">{item.role}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
