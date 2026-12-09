/**
 * useSocialProofSection Unit Tests — #1203, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. stats[] — 3개 통계, key/end/duration/suffix/color 매핑
 * 2. counts[] — 초기 [0,0,0] (visible=false → 카운터 미시작)
 * 3. testimonials — i18n returnObjects 결과 passthrough (배열 아닐 시 [] fallback)
 * 4. resolveStaggerDelayMs / resolveTestimonialsDelayMs
 * 5. resolveAvatarColor — index % 3 순환
 * 6. ref / visible 초기 상태
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type * as ReactI18nextModule from 'react-i18next';

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, opts?: { returnObjects?: boolean }) => {
        if (key === 'socialProof.testimonials' && opts?.returnObjects) {
          return [
            { name: 'Alpha', role: 'PM',  quote: 'Q1' },
            { name: 'Bravo', role: 'Eng', quote: 'Q2' },
          ];
        }
        return key;
      },
    }),
  };
});

import { useSocialProofSection } from '../useSocialProofSection';

describe('useSocialProofSection', () => {
  it('exposes 3 stats + zero-init counts + testimonials + delay/avatar resolvers', () => {
    const { result } = renderHook(() => useSocialProofSection());
    const vm = result.current;

    // 1. Stats list — 3 items, ordered, with full metadata.
    expect(vm.stats).toHaveLength(3);
    expect(vm.stats.map((s) => [s.key, s.end, s.duration, s.suffix, s.color])).toEqual([
      ['users',         500,  1800, '+', '#0088ff'],
      ['canvases',      2400, 2000, '+', '#8b5cf6'],
      ['aiGenerations', 8600, 2200, '+', '#ec4899'],
    ]);
    // Icon refs are exposed (Lucide components are functions).
    vm.stats.forEach((s) => expect(typeof s.Icon).toBe('object'));

    // 2. Counts initialise at 0 (RAF gated on visible — IntersectionObserver
    //    hasn't fired in jsdom, so counters never started).
    expect(vm.counts).toEqual([0, 0, 0]);

    // 3. Testimonials — i18n returnObjects passthrough.
    expect(vm.testimonials).toEqual([
      { name: 'Alpha', role: 'PM',  quote: 'Q1' },
      { name: 'Bravo', role: 'Eng', quote: 'Q2' },
    ]);

    // 4. Delay resolvers.
    expect(vm.resolveStaggerDelayMs(0)).toBe(0);
    expect(vm.resolveStaggerDelayMs(1)).toBe(100);
    expect(vm.resolveStaggerDelayMs(2)).toBe(200);
    expect(vm.resolveTestimonialsDelayMs()).toBe(500);

    // 5. Avatar palette cycles every 3.
    expect(vm.resolveAvatarColor(0)).toBe('#0088ff');
    expect(vm.resolveAvatarColor(1)).toBe('#8b5cf6');
    expect(vm.resolveAvatarColor(2)).toBe('#06b6d4');
    expect(vm.resolveAvatarColor(3)).toBe('#0088ff');

    // 6. Scroll reveal initial state.
    expect(vm.visible).toBe(false);
    expect(vm.ref).toBeDefined();
    expect(vm.ref.current).toBe(null);
  });
});
