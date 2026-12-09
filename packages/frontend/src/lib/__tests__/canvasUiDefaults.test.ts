import { describe, expect, it } from 'vitest';

import { DEFAULT_SHOW_MINIMAP, resolveShowMinimapSetting } from '@/lib/canvasUiDefaults';

describe('canvas UI defaults', () => {
  it('defaults minimap visibility to off when no saved setting exists', () => {
    expect(DEFAULT_SHOW_MINIMAP).toBe(false);
    expect(resolveShowMinimapSetting(undefined)).toBe(false);
  });

  it('preserves explicit saved minimap settings', () => {
    expect(resolveShowMinimapSetting(true)).toBe(true);
    expect(resolveShowMinimapSetting(false)).toBe(false);
  });

  it('casts non-boolean legacy values to false', () => {
    expect(resolveShowMinimapSetting('true' as unknown as boolean)).toBe(false);
    expect(resolveShowMinimapSetting(1 as unknown as boolean)).toBe(false);
  });
});
