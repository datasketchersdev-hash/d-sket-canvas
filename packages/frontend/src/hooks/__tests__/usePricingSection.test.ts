/**
 * usePricingSection Unit Tests — #1208 MVVM ViewModel
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

vi.mock('@/hooks/useScrollReveal', () => ({
  useScrollReveal: () => ({ ref: { current: null }, visible: false }),
}));

const mockSetBillingInterval = vi.fn();
const mockRetry = vi.fn();

vi.mock('@/components/landing/useLandingPlans', () => ({
  useLandingPlans: () => ({
    plans: [
      { id: 'free', name: 'Free' },
      { id: 'pro', name: 'Pro' },
    ],
    isLoading: false,
    fetchError: false,
    billingInterval: 'monthly',
    setBillingInterval: mockSetBillingInterval,
    retry: mockRetry,
  }),
}));

import { usePricingSection } from '../usePricingSection';

describe('usePricingSection', () => {
  it('exposes plans/billing state, merged ref, and stagger delay helper', () => {
    const { result } = renderHook(() => usePricingSection());

    // useLandingPlans 위임 확인
    expect(result.current.plans).toHaveLength(2);
    expect(result.current.billingInterval).toBe('monthly');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.fetchError).toBe(false);
    expect(result.current.visible).toBe(false);

    // stagger delay helper (i * 120)
    expect(result.current.getPlanAnimationDelay(0)).toBe(0);
    expect(result.current.getPlanAnimationDelay(1)).toBe(120);
    expect(result.current.getPlanAnimationDelay(2)).toBe(240);

    // pricingRef 콜백이 scrollReveal ref + section ref 양쪽 모두에 노드 할당
    const fakeNode = {} as HTMLElement;
    act(() => {
      result.current.pricingRef(fakeNode);
    });
    expect(result.current.pricingSectionRef.current).toBe(fakeNode);

    // setBillingInterval 위임 — 호출되면 useLandingPlans 의 setter 가 실행
    act(() => {
      result.current.setBillingInterval('yearly');
    });
    expect(mockSetBillingInterval).toHaveBeenCalledWith('yearly');

    // retry 위임
    act(() => {
      result.current.retry();
    });
    expect(mockRetry).toHaveBeenCalledOnce();
  });
});
