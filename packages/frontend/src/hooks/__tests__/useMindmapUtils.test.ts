/**
 * useMindmapUtils Unit Tests — #1259 MVVM ViewModel
 */

import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';

import {
  COLORS,
  getColor,
  splitEmoji,
  useMindmapUtils,
} from '../useMindmapUtils';

describe('useMindmapUtils', () => {
  it('exposes COLORS, getColor (1-based wrap, defaults), splitEmoji (emoji prefix), and a stable hook object', () => {
    // COLORS palette — 6 entries
    expect(COLORS).toHaveLength(6);
    expect(COLORS[0]).toMatch(/indigo/);

    // getColor: null/undefined → COLORS[0]
    expect(getColor(undefined)).toBe(COLORS[0]);
    expect(getColor(null)).toBe(COLORS[0]);
    // 0 / NaN / negative → COLORS[0]
    expect(getColor(0)).toBe(COLORS[0]);
    expect(getColor('abc')).toBe(COLORS[0]);
    expect(getColor(-3)).toBe(COLORS[0]);
    // 1-based mapping with wrap (length 6)
    expect(getColor(1)).toBe(COLORS[0]);
    expect(getColor(6)).toBe(COLORS[5]);
    expect(getColor(7)).toBe(COLORS[0]); // wrap
    // string input parsed as int
    expect(getColor('3')).toBe(COLORS[2]);

    // splitEmoji
    expect(splitEmoji('plain text')).toEqual({ emoji: null, rest: 'plain text' });
    expect(splitEmoji('🌟 starred item')).toEqual({ emoji: '🌟', rest: 'starred item' });

    // Hook returns the same fn refs and is stable across renders
    const { result, rerender } = renderHook(() => useMindmapUtils());
    expect(result.current.COLORS).toBe(COLORS);
    expect(result.current.getColor).toBe(getColor);
    expect(result.current.splitEmoji).toBe(splitEmoji);
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
