/**
 * useFeatureSection — #1206 MVVM ViewModel
 *
 * FeatureSection 컴포넌트의 비즈니스 로직 캡슐화:
 * - i18n 으로 FEATURES 데이터 구성 (icon/color/title/desc/tags)
 * - useScrollReveal 통합 → ref/visible/itemDelay 노출
 * - 색상 → 아이콘 wrapper background / icon color 매핑 (순수)
 *
 * View(FeatureSection.tsx) 는 이 훅 결과만 소비.
 */

import { LayoutGrid, Sparkles, Users } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';

import { useScrollReveal } from '@/hooks/useScrollReveal';

export type FeatureColor = 'primary' | 'secondary' | 'ai';

export interface FeatureItem {
  icon: ComponentType<{ className?: string }>;
  color: FeatureColor;
  title: string;
  desc: string;
  tags: string[];
}

export interface UseFeatureSectionResult {
  ref: ReturnType<typeof useScrollReveal>['ref'];
  visible: boolean;
  features: FeatureItem[];
  /** stagger delay (ms) for the i-th card based on visibility */
  itemDelay: (i: number) => string;
  /** background style for the icon wrapper */
  iconWrapperBackground: (color: FeatureColor) => string;
  /** text color class for the icon */
  iconColorClass: (color: FeatureColor) => string;
}

export function useFeatureSection(): UseFeatureSectionResult {
  const { t } = useTranslation('landing');
  const { ref, visible } = useScrollReveal();

  const features: FeatureItem[] = [
    {
      icon: LayoutGrid,
      color: 'primary',
      title: t('features.canvas.title'),
      desc: t('features.canvas.desc'),
      tags: t('features.canvas.tags', { returnObjects: true }) as string[],
    },
    {
      icon: Sparkles,
      color: 'ai',
      title: t('features.ai.title'),
      desc: t('features.ai.desc'),
      tags: t('features.ai.tags', { returnObjects: true }) as string[],
    },
    {
      icon: Users,
      color: 'secondary',
      title: t('features.collaboration.title'),
      desc: t('features.collaboration.desc'),
      tags: t('features.collaboration.tags', { returnObjects: true }) as string[],
    },
  ];

  const itemDelay = (i: number) => (visible ? `${i * 110}ms` : '0ms');

  const iconWrapperBackground = (color: FeatureColor) =>
    color === 'ai'
      ? 'var(--gradient-ai)'
      : color === 'primary'
        ? 'color-mix(in srgb, #0088FF 12%, transparent)'
        : 'color-mix(in srgb, #8B5CF6 12%, transparent)';

  const iconColorClass = (color: FeatureColor) =>
    color === 'ai'
      ? 'text-white'
      : color === 'primary'
        ? 'text-primary-500'
        : 'text-secondary-500';

  return { ref, visible, features, itemDelay, iconWrapperBackground, iconColorClass };
}
