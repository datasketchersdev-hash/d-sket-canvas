/**
 * useHeroSection Unit Tests — #1205, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 상태 — orbs / mockupNodes / edgePaths / flowChips / collaboratorSwatches 갯수와 핵심 필드
 * 2. resolveNodeAccent — color 토큰 → CSS 값 매핑
 * 3. t / cn — 의존 유틸 노출 확인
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

import { useHeroSection } from '../useHeroSection';

describe('useHeroSection', () => {
  it('exposes the expected ViewModel shape with frozen layout data', () => {
    const { result } = renderHook(() => useHeroSection());
    const vm = result.current;

    // 1. Counts match the original HeroSection.tsx hard-coded arrays.
    expect(vm.orbs).toHaveLength(3);
    expect(vm.mockupNodes).toHaveLength(6);
    expect(vm.edgePaths).toHaveLength(4);
    expect(vm.flowChips).toHaveLength(3);
    expect(vm.collaboratorSwatches).toEqual(['#0088ff', '#8b5cf6', '#06b6d4']);

    // First orb keeps the gradient-ai layout exactly.
    expect(vm.orbs[0]).toMatchObject({
      background: 'var(--gradient-ai)',
      left: '20%',
      top: '18%',
      positionClass: 'landing-orb-1',
    });

    // Flow chips preserve i18n key order (Mic → Sparkles → LayoutGrid).
    expect(vm.flowChips.map((c) => c.i18nKey)).toEqual([
      'hero.flowVoiceMeeting',
      'hero.flowAiStructure',
      'hero.flowDiagram',
    ]);

    // 2. resolveNodeAccent maps each color token to the original CSS value.
    expect(vm.resolveNodeAccent('primary')).toBe('var(--gradient-ai)');
    expect(vm.resolveNodeAccent('secondary')).toBe('#8b5cf6');
    expect(vm.resolveNodeAccent('accent')).toBe('#06b6d4');

    // 3. Utility passthrough.
    expect(typeof vm.t).toBe('function');
    expect(vm.t('hero.badge')).toBe('hero.badge'); // mocked identity translator
    expect(typeof vm.cn).toBe('function');
  });
});
