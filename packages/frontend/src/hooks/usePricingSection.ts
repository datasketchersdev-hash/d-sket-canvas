/**
 * usePricingSection — #1208 MVVM ViewModel
 *
 * PricingSection 컴포넌트의 비즈니스 로직 캡슐화:
 * - useLandingPlans 위임 (plans/isLoading/fetchError/billingInterval/retry)
 * - useScrollReveal + section ref 병합 callback ref
 * - 카드 stagger animationDelay 계산 (순수)
 *
 * View(PricingSection.tsx) 는 이 훅 결과만 소비.
 */

import { useCallback, useRef } from 'react';

import { useScrollReveal } from '@/hooks/useScrollReveal';
import { useLandingPlans } from '@/components/landing/useLandingPlans';
import type { SubscriptionPlan, BillingInterval } from '@/lib/api';

export interface UsePricingSectionResult {
  pricingRef: (node: HTMLElement | null) => void;
  pricingSectionRef: React.MutableRefObject<HTMLElement | null>;
  visible: boolean;

  plans: SubscriptionPlan[];
  isLoading: boolean;
  fetchError: boolean;
  billingInterval: BillingInterval;
  setBillingInterval: (interval: BillingInterval) => void;
  retry: () => void;

  /** stagger delay (ms) for the i-th card */
  getPlanAnimationDelay: (i: number) => number;
}

export function usePricingSection(): UsePricingSectionResult {
  const { ref: scrollRevealRef, visible } = useScrollReveal();
  const pricingSectionRef = useRef<HTMLElement>(null);

  // callback ref: useScrollReveal의 ref와 section ref를 병합
  const pricingRef = useCallback(
    (node: HTMLElement | null) => {
      (scrollRevealRef as React.MutableRefObject<HTMLElement | null>).current = node;
      (pricingSectionRef as React.MutableRefObject<HTMLElement | null>).current = node;
    },
    [scrollRevealRef],
  );

  const { plans, isLoading, fetchError, billingInterval, setBillingInterval, retry } =
    useLandingPlans();

  const getPlanAnimationDelay = (i: number) => i * 120;

  return {
    pricingRef,
    pricingSectionRef,
    visible,
    plans,
    isLoading,
    fetchError,
    billingInterval,
    setBillingInterval,
    retry,
    getPlanAnimationDelay,
  };
}
