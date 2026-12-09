/**
 * @d-sket/design-system Tailwind Preset
 *
 * 색상/폰트/애니메이션 토큰의 단일 출처. frontend는 이 preset을 extends 해서
 * 콘텐츠 경로만 추가한다.
 *
 *   // packages/frontend/tailwind.config.ts
 *   import preset from '@d-sket/design-system/tailwind-preset';
 *   export default { presets: [preset], content: [...] };
 *
 * darkMode/safelist/future 같은 전략 옵션도 preset에 포함되어 일관성 유지.
 */
import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

/**
 * Single Source of Truth — 팔레트 색상 상수.
 * Tailwind 테마에서 직접 사용 + addBase 플러그인이 동일 값으로
 * CSS 커스텀 프로퍼티(`--color-primary-50` 등)를 자동 생성.
 *
 * 다크 모드 오버라이드는 styles/globals.css에서 `[data-theme='dark']`로 관리
 * (다크 모드는 밝기/채도가 다른 별도 색상이라 여기에 포함하지 않음).
 */
export const PALETTE = {
  primary:   { 50:'#E6F3FF', 100:'#CCE7FF', 200:'#99CFFF', 300:'#66B7FF', 400:'#339FFF', 500:'#0088FF', 600:'#006DCC', 700:'#005299', 800:'#003666', 900:'#001B33' },
  secondary: { 50:'#F5F3FF', 100:'#EDE9FE', 200:'#DDD6FE', 300:'#C4B5FD', 400:'#A78BFA', 500:'#8B5CF6', 600:'#7C3AED', 700:'#6D28D9', 800:'#5B21B6', 900:'#4C1D95' },
  accent:    { 50:'#ECFEFF', 100:'#CFFAFE', 200:'#A5F3FC', 300:'#67E8F9', 400:'#22D3EE', 500:'#06B6D4', 600:'#0891B2', 700:'#0E7490', 800:'#155E75', 900:'#164E63' },
  success:   { 50:'#F0FDF4', 100:'#DCFCE7', 500:'#22C55E', 600:'#16A34A', 700:'#15803D' },
  warning:   { 50:'#FFFBEB', 100:'#FEF3C7', 500:'#F59E0B', 600:'#D97706', 700:'#B45309' },
  error:     { 50:'#FEF2F2', 100:'#FEE2E2', 500:'#EF4444', 600:'#DC2626', 700:'#B91C1C' },
  info:      { 50:'#EFF6FF', 100:'#DBEAFE', 500:'#3B82F6', 600:'#2563EB', 700:'#1D4ED8' },
} as const;

/** PALETTE → :root CSS 커스텀 프로퍼티 자동 생성 (`--color-primary-500` 등). */
export const paletteVarsPlugin = plugin(({ addBase }) => {
  const vars: Record<string, string> = {};
  for (const [name, shades] of Object.entries(PALETTE)) {
    for (const [shade, hex] of Object.entries(shades)) {
      vars[`--color-${name}-${shade}`] = hex.toLowerCase();
    }
  }
  addBase({ ':root': vars });
});

const preset: Partial<Config> = {
  darkMode: ['class', '[data-theme="dark"]'],
  safelist: [
    { pattern: /^(bg|border|text)-(red|orange|yellow|green|blue|purple)-(50|100|400|500|950)/ },
    { pattern: /^animate-/ },
    { pattern: /^(grid|flex)-(cols|rows)-/ },
  ],
  future: {
    hoverOnlyWhenSupported: true,
    respectDefaultRingColorOpacity: true,
  },
  theme: {
    extend: {
      colors: {
        primary:   { ...PALETTE.primary,   DEFAULT: PALETTE.primary[500] },
        secondary: { ...PALETTE.secondary, DEFAULT: PALETTE.secondary[500] },
        accent:    { ...PALETTE.accent,    DEFAULT: PALETTE.accent[500] },
        success:   { ...PALETTE.success,   DEFAULT: PALETTE.success[500] },
        warning:   { ...PALETTE.warning,   DEFAULT: PALETTE.warning[500] },
        error:     { ...PALETTE.error,     DEFAULT: PALETTE.error[500] },
        info:      { ...PALETTE.info,      DEFAULT: PALETTE.info[500] },
        canvas: {
          1: 'var(--color-canvas-1)',
          2: 'var(--color-canvas-2)',
          3: 'var(--color-canvas-3)',
          4: 'var(--color-canvas-4)',
          5: 'var(--color-canvas-5)',
          6: 'var(--color-canvas-6)',
        },
      },
      backgroundColor: {
        // Channel-format aliases — enables bg-X/N opacity modifiers.
        // bg-X (no opacity) still resolves to the full color via alpha=1.
        background: 'rgb(var(--color-background-rgb) / <alpha-value>)',
        'background-secondary': 'rgb(var(--color-background-secondary-rgb) / <alpha-value>)',
        surface: 'rgb(var(--color-surface-rgb) / <alpha-value>)',
        'surface-hover': 'rgb(var(--color-surface-hover-rgb) / <alpha-value>)',
        'surface-raised': 'rgb(var(--color-surface-raised-rgb) / <alpha-value>)',
        // surface-elevated stays as direct var — no opacity modifier needed in practice.
        'surface-elevated': 'var(--color-surface-elevated)',
      },
      ringColor: {
        // bg-primary/30 ergonomics for ring-primary/30 (used in selection/focus styles).
        primary: 'rgb(var(--color-primary-rgb) / <alpha-value>)',
      },
      textColor: {
        primary: 'var(--color-text-primary)',
        secondary: 'var(--color-text-secondary)',
        tertiary: 'var(--color-text-tertiary)',
        disabled: 'var(--color-text-disabled)',
        inverse: 'var(--color-text-inverse)',
        link: 'var(--color-text-link)',
      },
      borderColor: {
        DEFAULT: 'var(--color-border)',
        strong: 'var(--color-border-strong)',
        focus: 'var(--color-border-focus)',
      },
      backgroundImage: {
        'gradient-ai': 'var(--gradient-ai)',
        'gradient-ai-hover': 'var(--gradient-ai-hover)',
      },
      boxShadow: {
        'glow-ai': 'var(--glow-ai)',
        'glow-ai-intense': 'var(--glow-ai-intense)',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'Monaco', 'monospace'],
      },
      animation: {
        'fade-in':    'fadeIn 0.2s ease-out',
        'fade-out':   'fadeOut 0.2s ease-in',
        'slide-up':   'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'scale-in':   'scaleIn 0.2s ease-out',
        'scale-out':  'scaleOut 0.2s ease-in',
        'sheet-up':   'sheetUp 300ms ease-out',
        'sheet-down': 'sheetDown 200ms ease-in',
        pulse: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn:  { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        fadeOut: { '0%': { opacity: '1' }, '100%': { opacity: '0' } },
        slideUp:   { '0%': { opacity: '0', transform: 'translateY(10px)' },  '100%': { opacity: '1', transform: 'translateY(0)' } },
        slideDown: { '0%': { opacity: '0', transform: 'translateY(-10px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        scaleIn:   { '0%': { opacity: '0', transform: 'scale(0.95)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
        scaleOut:  { '0%': { opacity: '1', transform: 'scale(1)' },    '100%': { opacity: '0', transform: 'scale(0.95)' } },
        sheetUp:   { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'translateY(0)' } },
        sheetDown: { '0%': { transform: 'translateY(0)' },    '100%': { transform: 'translateY(100%)' } },
      },
    },
  },
  plugins: [paletteVarsPlugin],
};

export default preset;
