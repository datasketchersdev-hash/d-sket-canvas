/**
 * Theme Transition Tests — #86
 *
 * Verifies that toggling the theme:
 *   1. Adds `.theme-transitioning` to <html> immediately
 *   2. Removes the class ~320 ms later
 *   3. Does NOT add the class when prefers-reduced-motion: reduce
 *   4. System-theme (prefers-color-scheme) listener also triggers animation
 *   5. globals.css contains the required transition rules (static content check)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ── Mocks ───────────────────────────────────────────────────────────────────

// Zustand persist uses localStorage — already mocked in setup.ts
// We need a controllable matchMedia stub
let prefersReducedMotion = false;
let prefersDark = false;

const makeMediaQueryList = (matches: boolean) => ({
  matches,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
});

vi.stubGlobal(
  'matchMedia',
  vi.fn((query: string) => {
    if (query === '(prefers-reduced-motion: reduce)') {
      return makeMediaQueryList(prefersReducedMotion);
    }
    if (query === '(prefers-color-scheme: dark)') {
      return makeMediaQueryList(prefersDark);
    }
    return makeMediaQueryList(false);
  })
);

// settingsStore uses `persist` which needs `localStorage` (handled by setup.ts)
// Import AFTER mocks
import { useSettingsStore } from '@/store/settingsStore';

// ── Helpers ──────────────────────────────────────────────────────────────────

function getRoot() {
  return document.documentElement;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('theme-transitioning class — manual toggle', () => {
  beforeEach(() => {
    prefersReducedMotion = false;
    prefersDark = false;
    // Reset DOM state
    getRoot().classList.remove('dark', 'theme-transitioning');
    getRoot().removeAttribute('data-theme');
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('adds .theme-transitioning immediately on setTheme("dark")', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().classList.contains('theme-transitioning')).toBe(true);
  });

  it('adds .dark class on setTheme("dark")', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().classList.contains('dark')).toBe(true);
  });

  it('removes .dark class on setTheme("light")', () => {
    useSettingsStore.getState().setTheme('dark');
    useSettingsStore.getState().setTheme('light');
    expect(getRoot().classList.contains('dark')).toBe(false);
  });

  it('removes .theme-transitioning after 320 ms', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().classList.contains('theme-transitioning')).toBe(true);
    vi.advanceTimersByTime(320);
    expect(getRoot().classList.contains('theme-transitioning')).toBe(false);
  });

  it('class is still present at 319 ms', () => {
    useSettingsStore.getState().setTheme('light');
    vi.advanceTimersByTime(319);
    expect(getRoot().classList.contains('theme-transitioning')).toBe(true);
  });

  it('sets data-theme attribute correctly', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().getAttribute('data-theme')).toBe('dark');

    useSettingsStore.getState().setTheme('light');
    expect(getRoot().getAttribute('data-theme')).toBe('light');
  });
});

describe('theme-transitioning — prefers-reduced-motion', () => {
  beforeEach(() => {
    prefersReducedMotion = true;
    getRoot().classList.remove('dark', 'theme-transitioning');
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    prefersReducedMotion = false;
  });

  it('does NOT add .theme-transitioning when reduced-motion is preferred', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().classList.contains('theme-transitioning')).toBe(false);
  });

  it('still applies the dark class correctly', () => {
    useSettingsStore.getState().setTheme('dark');
    expect(getRoot().classList.contains('dark')).toBe(true);
  });
});

describe('theme-transitioning — system theme', () => {
  beforeEach(() => {
    prefersReducedMotion = false;
    prefersDark = true;
    getRoot().classList.remove('dark', 'theme-transitioning');
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    prefersDark = false;
  });

  it('resolves "system" to dark when OS prefers dark', () => {
    useSettingsStore.getState().setTheme('system');
    expect(getRoot().classList.contains('dark')).toBe(true);
  });

  it('adds .theme-transitioning for system theme switch', () => {
    useSettingsStore.getState().setTheme('system');
    expect(getRoot().classList.contains('theme-transitioning')).toBe(true);
  });

  it('removes .theme-transitioning after 320 ms for system theme', () => {
    useSettingsStore.getState().setTheme('system');
    vi.advanceTimersByTime(320);
    expect(getRoot().classList.contains('theme-transitioning')).toBe(false);
  });
});

// ── Static CSS content checks ─────────────────────────────────────────────

describe('globals.css — transition rules', () => {
  // design-system 분리(Plan-1) 후 globals.css는 @d-sket/design-system 패키지로 이전.
  const cssPath = resolve(
    __dirname,
    '../../../../design-system/src/styles/globals.css'
  );
  let css: string;

  beforeEach(() => {
    css = readFileSync(cssPath, 'utf-8');
  });

  it('body has background-color transition', () => {
    expect(css).toMatch(/body[\s\S]*?transition:[\s\S]*?background-color\s+300ms/);
  });

  it('body has color transition', () => {
    expect(css).toMatch(/body[\s\S]*?transition:[\s\S]*?color\s+300ms/);
  });

  it('.theme-transitioning rule targets *, *::before, *::after', () => {
    expect(css).toContain('.theme-transitioning *');
    expect(css).toContain('.theme-transitioning *::before');
    expect(css).toContain('.theme-transitioning *::after');
  });

  it('.theme-transitioning transitions background-color', () => {
    // The rule must include background-color in transition-property
    const block = css.slice(css.indexOf('.theme-transitioning'));
    expect(block).toContain('background-color');
  });

  it('.theme-transitioning transitions border-color', () => {
    const block = css.slice(css.indexOf('.theme-transitioning'));
    expect(block).toContain('border-color');
  });

  it('prefers-reduced-motion block disables transitions', () => {
    expect(css).toContain('prefers-reduced-motion');
    // Inside reduced-motion, body and .theme-transitioning must have transition: none
    const motionBlock = css.slice(css.indexOf('prefers-reduced-motion'));
    expect(motionBlock).toContain('transition: none');
  });
});
