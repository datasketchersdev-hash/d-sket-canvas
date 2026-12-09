/**
 * useFeatureSection Unit Tests — #1206 MVVM ViewModel
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { returnObjects?: boolean }) => {
      if (opts?.returnObjects) {
        return [`tag:${key}.0`, `tag:${key}.1`];
      }
      return key;
    },
  }),
}));

vi.mock('@/hooks/useScrollReveal', () => ({
  useScrollReveal: () => ({ ref: { current: null }, visible: false }),
}));

import { useFeatureSection } from '../useFeatureSection';

describe('useFeatureSection', () => {
  it('exposes 3 features (canvas/ai/collaboration) with i18n title/desc/tags + helper outputs', () => {
    const { result } = renderHook(() => useFeatureSection());

    // 3 features in fixed order
    expect(result.current.features).toHaveLength(3);
    expect(result.current.features.map((f) => f.color)).toEqual(['primary', 'ai', 'secondary']);
    expect(result.current.features.map((f) => f.title)).toEqual([
      'features.canvas.title',
      'features.ai.title',
      'features.collaboration.title',
    ]);

    // tags resolved as array
    for (const f of result.current.features) {
      expect(f.tags).toHaveLength(2);
      expect(f.tags[0]).toMatch(/^tag:features\./);
    }

    // visible=false → all delays "0ms"
    expect(result.current.visible).toBe(false);
    expect(result.current.itemDelay(0)).toBe('0ms');
    expect(result.current.itemDelay(2)).toBe('0ms');

    // background mapping
    expect(result.current.iconWrapperBackground('ai')).toBe('var(--gradient-ai)');
    expect(result.current.iconWrapperBackground('primary')).toContain('#0088FF');
    expect(result.current.iconWrapperBackground('secondary')).toContain('#8B5CF6');

    // icon color class mapping
    expect(result.current.iconColorClass('ai')).toBe('text-white');
    expect(result.current.iconColorClass('primary')).toBe('text-primary-500');
    expect(result.current.iconColorClass('secondary')).toBe('text-secondary-500');
  });
});
