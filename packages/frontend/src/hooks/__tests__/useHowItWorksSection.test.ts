/**
 * useHowItWorksSection Unit Tests — #1207, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. steps[] — 3단계 순서/번호/색상 토큰/i18n 키 매핑
 * 2. resolveBadgeStyle — color 분기(ai/primary/secondary)
 * 3. resolveIconBgStyle / resolveIconColorClass — secondary vs default
 * 4. resolveStepDelayMs — index × 130
 * 5. useScrollReveal 의존 — 초기 visible=false, ref 노출
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type * as ReactI18nextModule from 'react-i18next';

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key }),
  };
});

import { useHowItWorksSection } from '../useHowItWorksSection';

describe('useHowItWorksSection', () => {
  it('exposes 3 steps + style resolvers + scroll reveal binding', () => {
    const { result } = renderHook(() => useHowItWorksSection());
    const vm = result.current;

    // 1. Step list — order, num, color tokens, i18n key shape.
    expect(vm.steps).toHaveLength(3);
    expect(vm.steps.map((s) => [s.num, s.color])).toEqual([
      ['01', 'primary'],
      ['02', 'ai'],
      ['03', 'secondary'],
    ]);
    expect(vm.steps.map((s) => s.title)).toEqual([
      'howItWorks.steps.prompt.title',
      'howItWorks.steps.generate.title',
      'howItWorks.steps.collaborate.title',
    ]);
    expect(vm.steps[1].example).toBe('howItWorks.steps.generate.example');

    // 2. Badge style branches.
    expect(vm.resolveBadgeStyle('ai')).toEqual({
      background: 'var(--gradient-ai)',
      color: 'var(--color-text-inverse)',
    });
    expect(vm.resolveBadgeStyle('primary')).toEqual({
      background: 'var(--color-primary-badge-bg)',
      color: 'var(--color-text-link)',
    });
    expect(vm.resolveBadgeStyle('secondary')).toEqual({
      background: 'var(--color-secondary-badge-bg)',
      color: 'var(--color-secondary-500)',
    });

    // 3. Icon background + color class branches.
    expect(vm.resolveIconBgStyle('secondary')).toEqual({ background: 'var(--color-secondary-icon-bg)' });
    expect(vm.resolveIconBgStyle('primary')).toEqual({ background: 'var(--color-primary-icon-bg)' });
    expect(vm.resolveIconBgStyle('ai')).toEqual({ background: 'var(--color-primary-icon-bg)' });
    expect(vm.resolveIconColorClass('secondary')).toBe('text-secondary-500');
    expect(vm.resolveIconColorClass('primary')).toBe('text-primary-500');
    expect(vm.resolveIconColorClass('ai')).toBe('text-primary-500');

    // 4. Stagger delay = index × 130 ms.
    expect(vm.resolveStepDelayMs(0)).toBe(0);
    expect(vm.resolveStepDelayMs(1)).toBe(130);
    expect(vm.resolveStepDelayMs(2)).toBe(260);

    // 5. Scroll reveal — initial visible=false (IntersectionObserver not fired yet),
    //    ref is exposed for the View to attach.
    expect(vm.visible).toBe(false);
    expect(vm.ref).toBeDefined();
    expect(vm.ref.current).toBe(null);
  });
});
