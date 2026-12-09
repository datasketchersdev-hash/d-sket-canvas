/**
 * useHowItWorksSection — ViewModel for `<HowItWorksSection>` (#1207, EPIC #1202 Phase 1)
 *
 * Encapsulates: i18n, scroll-reveal observer (`useScrollReveal`), the 3-step
 * landing data (number/icon/color/i18n keys), and the per-step style resolvers
 * for badge/icon backgrounds. View becomes a pure renderer.
 *
 * Pure extraction — output identical to the pre-refactor component.
 */
import { useTranslation } from 'react-i18next';
import {
  MessageSquare,
  Sparkles,
  Share2,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { useScrollReveal } from '@/hooks/useScrollReveal';

export type HowItWorksColor = 'primary' | 'ai' | 'secondary';

export type HowItWorksStep = {
  num: string;
  Icon: LucideIcon;
  color: HowItWorksColor;
  title: string;
  desc: string;
  example: string;
};

const STEP_DEFS: ReadonlyArray<{
  num: string;
  Icon: LucideIcon;
  color: HowItWorksColor;
  i18nKey: 'prompt' | 'generate' | 'collaborate';
}> = [
  { num: '01', Icon: MessageSquare, color: 'primary',   i18nKey: 'prompt' },
  { num: '02', Icon: Sparkles,      color: 'ai',        i18nKey: 'generate' },
  { num: '03', Icon: Share2,        color: 'secondary', i18nKey: 'collaborate' },
];

export interface UseHowItWorksSectionResult {
  t: ReturnType<typeof useTranslation<'landing'>>['t'];
  ref: ReturnType<typeof useScrollReveal>['ref'];
  visible: boolean;
  steps: HowItWorksStep[];
  resolveBadgeStyle: (color: HowItWorksColor) => React.CSSProperties;
  resolveIconBgStyle: (color: HowItWorksColor) => React.CSSProperties;
  resolveIconColorClass: (color: HowItWorksColor) => string;
  resolveStepDelayMs: (index: number) => number;
  cn: typeof cn;
}

export function useHowItWorksSection(): UseHowItWorksSectionResult {
  const { t } = useTranslation('landing');
  const { ref, visible } = useScrollReveal();

  const steps: HowItWorksStep[] = STEP_DEFS.map(({ num, Icon, color, i18nKey }) => ({
    num,
    Icon,
    color,
    title: t(`howItWorks.steps.${i18nKey}.title`),
    desc: t(`howItWorks.steps.${i18nKey}.desc`),
    example: t(`howItWorks.steps.${i18nKey}.example`),
  }));

  return {
    t,
    ref,
    visible,
    steps,
    resolveBadgeStyle: (color) =>
      color === 'ai'
        ? { background: 'var(--gradient-ai)', color: 'var(--color-text-inverse)' }
        : color === 'primary'
          ? { background: 'var(--color-primary-badge-bg)', color: 'var(--color-text-link)' }
          : { background: 'var(--color-secondary-badge-bg)', color: 'var(--color-secondary-500)' },
    resolveIconBgStyle: (color) =>
      color === 'secondary'
        ? { background: 'var(--color-secondary-icon-bg)' }
        : { background: 'var(--color-primary-icon-bg)' },
    resolveIconColorClass: (color) =>
      color === 'secondary' ? 'text-secondary-500' : 'text-primary-500',
    resolveStepDelayMs: (index) => index * 130,
    cn,
  };
}
