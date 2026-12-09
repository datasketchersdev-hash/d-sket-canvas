import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, ChevronRight } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { useHeroSection } from '@/hooks/useHeroSection';

export function HeroSection() {
  const vm = useHeroSection();
  const { t, cn } = vm;

  return (
    <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 pt-16 text-center">
      {/* Floating background orbs */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        {vm.orbs.map((orb, i) => (
          <div
            key={i}
            className={cn('absolute rounded-full blur-3xl', orb.opacityClass, orb.positionClass)}
            style={{
              background: orb.background,
              width: orb.width,
              height: orb.height,
              left: orb.left,
              right: orb.right,
              top: orb.top,
            }}
          />
        ))}
      </div>

      {/* Badge */}
      <div className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-1.5 text-sm">
        <Sparkles className="h-3.5 w-3.5 text-primary-500" />
        <span className="text-[var(--color-text-secondary)]">{t('hero.badge')}</span>
      </div>

      {/* Headline */}
      <h1 className="max-w-3xl text-5xl font-bold leading-tight tracking-tight sm:text-6xl [word-break:keep-all]">
        <span className="text-gradient-ai">{t('hero.headline1')}</span>{' '}
        <span className="block text-[var(--color-text-primary)]">{t('hero.headline2')}</span>
      </h1>

      {/* Subheadline */}
      <p className="mt-6 max-w-xl text-lg text-[var(--color-text-secondary)] [word-break:keep-all]">
        {t('hero.subheadline1')}
        <br className="hidden sm:block" />
        {t('hero.subheadline2')}
      </p>

      {/* CTA Buttons */}
      <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
        <Button variant="ai" size="lg" asChild>
          <Link to="/auth/register" className="flex items-center gap-2">
            {t('hero.ctaPrimary')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
        <Button variant="outline" size="lg" asChild>
          <Link to="/auth/login">{t('hero.ctaLogin')}</Link>
        </Button>
      </div>

      {/* Trust note */}
      <p className="mt-4 text-xs text-[var(--color-text-secondary)]">
        {t('hero.trustNote')}
      </p>

      {/* #92: Meeting-to-diagram flow visualization */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--color-text-secondary)]">
        {vm.flowChips.map((chip, i) => (
          <span key={chip.i18nKey} className="contents">
            <span className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5', chip.toneClass)}>
              <chip.Icon className="h-3.5 w-3.5" aria-hidden="true" /> {t(chip.i18nKey)}
            </span>
            {i < vm.flowChips.length - 1 && (
              <ChevronRight className="h-4 w-4 text-[var(--color-text-tertiary)] landing-flow-arrow" aria-hidden="true" />
            )}
          </span>
        ))}
      </div>

      {/* Preview mockup */}
      <div className="mt-16 w-full max-w-4xl">
        <div
          className="relative overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-2xl"
          style={{ boxShadow: 'var(--glow-ai)' }}
        >
          {/* Mockup toolbar */}
          <div className="flex h-10 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4">
            <div className="h-2.5 w-2.5 rounded-full bg-error-500 opacity-60" />
            <div className="h-2.5 w-2.5 rounded-full bg-warning-500 opacity-60" />
            <div className="h-2.5 w-2.5 rounded-full bg-success-500 opacity-60" />
            <div className="ml-4 flex-1 rounded-md bg-[var(--color-background-secondary)] px-3 py-1 text-xs text-[var(--color-text-secondary)]">
              d-sket.com/canvas/my-project
            </div>
            <div className="flex -space-x-2" aria-hidden="true">
              {vm.collaboratorSwatches.map((color, i) => (
                <div
                  key={i}
                  className="h-5 w-5 rounded-full ring-2 ring-[var(--color-surface)]"
                  style={{ background: color }}
                />
              ))}
            </div>
          </div>

          {/* Mockup canvas area */}
          <div className="relative grid aspect-video place-items-center bg-[var(--color-background-secondary)]">
            {/* Dot grid background */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage: 'radial-gradient(circle, var(--color-text-secondary) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            />

            {/* Abstract canvas nodes */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {vm.mockupNodes.map((node, i) => (
                <div
                  key={i}
                  className={cn(
                    'absolute rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 shadow-md',
                    node.cls,
                  )}
                  style={{ left: node.x, top: node.y, width: node.w }}
                >
                  <div
                    className="mb-1.5 h-1.5 rounded-full"
                    style={{ background: vm.resolveNodeAccent(node.color), opacity: 0.7 }}
                  />
                  <div className="space-y-1">
                    <div className="h-1 w-3/4 rounded-full bg-[var(--color-border-strong)] opacity-50" />
                    <div className="h-1 w-1/2 rounded-full bg-[var(--color-border)] opacity-40" />
                  </div>
                </div>
              ))}

              {/* Connection lines */}
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="edge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0088ff" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.4" />
                  </linearGradient>
                </defs>
                {vm.edgePaths.map((edge, i) => (
                  <path
                    key={i}
                    d={edge.d}
                    stroke="url(#edge-grad)"
                    strokeWidth="1.5"
                    fill="none"
                    strokeDasharray={edge.dasharray}
                    strokeDashoffset={edge.dasharray}
                    className="landing-edge-draw"
                    style={edge.delaySec ? { animationDelay: `${edge.delaySec}s` } : undefined}
                  />
                ))}
              </svg>
            </div>

            {/* Center AI badge */}
            <div className="relative z-10 flex flex-col items-center gap-3">
              <div
                className="flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg animate-glow"
                style={{ background: 'var(--gradient-ai)' }}
              >
                <Sparkles className="h-7 w-7 text-white" />
              </div>
              <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                {t('hero.aiConnecting')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
