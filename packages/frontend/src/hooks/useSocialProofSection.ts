/**
 * useSocialProofSection — ViewModel for `<SocialProofSection>` (#1203, EPIC #1202 Phase 1)
 *
 * Encapsulates: i18n + scroll-reveal observer + 3× animated counters (RAF eased
 * easeOutCubic, gated on visibility) + testimonials list (i18n returnObjects)
 * + stagger delay / avatar color resolvers.
 *
 * Pure extraction — `useAnimatedCounter` helper is moved verbatim from the
 * original component to preserve identical animation timing and RAF scheduling.
 * Behavior diff vs. pre-refactor View = 0.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  Sparkles,
  FileText,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { useScrollReveal } from '@/hooks/useScrollReveal';

// ── Animated counter (verbatim from SocialProofSection.tsx pre-refactor) ─────
function useAnimatedCounter(end: number, duration = 1800, startOnVisible = false) {
  const [count, setCount] = useState(0);
  const [started, setStarted] = useState(!startOnVisible);

  const start = useCallback(() => setStarted(true), []);

  useEffect(() => {
    if (!started) return;
    let raf: number;
    const startTime = performance.now();

    function tick(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.floor(eased * end));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    }

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [end, duration, started]);

  return { count, start };
}

// ── Stats / palette constants (#876 milestone-bumped numbers) ───────────────
const STAT_USERS = 500;
const STAT_CANVASES = 2400;
const STAT_AI_GENERATIONS = 8600;

export type SocialProofStat = {
  key: 'users' | 'canvases' | 'aiGenerations';
  end: number;
  duration: number;
  suffix: string;
  Icon: LucideIcon;
  color: string;
};

const STATS = [
  { key: 'users',         end: STAT_USERS,         duration: 1800, suffix: '+', Icon: Users,    color: '#0088ff' },
  { key: 'canvases',      end: STAT_CANVASES,      duration: 2000, suffix: '+', Icon: FileText, color: '#8b5cf6' },
  { key: 'aiGenerations', end: STAT_AI_GENERATIONS, duration: 2200, suffix: '+', Icon: Sparkles, color: '#ec4899' },
] as const satisfies ReadonlyArray<SocialProofStat>;

const AVATAR_COLORS = ['#0088ff', '#8b5cf6', '#06b6d4'] as const;

export type SocialProofTestimonial = {
  name: string;
  role: string;
  quote: string;
};

export interface UseSocialProofSectionResult {
  t: ReturnType<typeof useTranslation<'landing'>>['t'];
  ref: ReturnType<typeof useScrollReveal>['ref'];
  visible: boolean;
  stats: ReadonlyArray<SocialProofStat>;
  counts: number[];
  testimonials: SocialProofTestimonial[];
  resolveStaggerDelayMs: (index: number) => number;
  resolveTestimonialsDelayMs: () => number;
  resolveAvatarColor: (index: number) => string;
  cn: typeof cn;
}

export function useSocialProofSection(): UseSocialProofSectionResult {
  const { t } = useTranslation('landing');
  const { ref, visible } = useScrollReveal(0.15);

  const [s0, s1, s2] = STATS;
  const stat0 = useAnimatedCounter(s0.end, s0.duration, true);
  const stat1 = useAnimatedCounter(s1.end, s1.duration, true);
  const stat2 = useAnimatedCounter(s2.end, s2.duration, true);
  const counters = [stat0, stat1, stat2];

  const rawTestimonials = t('socialProof.testimonials', { returnObjects: true }) as
    | SocialProofTestimonial[]
    | string;
  const testimonials: SocialProofTestimonial[] = Array.isArray(rawTestimonials)
    ? rawTestimonials
    : [];

  useEffect(() => {
    if (visible) {
      counters.forEach((c) => c.start());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return {
    t,
    ref,
    visible,
    stats: STATS,
    counts: counters.map((c) => c.count),
    testimonials,
    resolveStaggerDelayMs: (index) => index * 100,
    resolveTestimonialsDelayMs: () => 500,
    resolveAvatarColor: (index) => AVATAR_COLORS[index % AVATAR_COLORS.length] ?? AVATAR_COLORS[0],
    cn,
  };
}
