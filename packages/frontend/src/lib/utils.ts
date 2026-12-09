import i18n from '@/lib/i18n';

// cn 헬퍼는 @d-sket/design-system에 단일 정의 (187개 기존 import 사이트 보존을 위해 re-export).
export { cn } from '@d-sket/design-system';

/**
 * Generate a unique ID
 */
export function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Delay execution for specified milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * I18N-BUG-002/003: i18n 언어 → BCP 47 locale 변환 헬퍼 (exported)
 * formatDate/formatRelativeTime/formatPrice 기본 locale을 동적으로 결정
 */
export function getI18nLocale(): string {
  const lang = i18n.language?.split('-')[0] || 'ko';
  const localeMap: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };
  return localeMap[lang] ?? 'ko-KR';
}

/**
 * Format date to locale string
 */
export function formatDate(date: string | Date, locale?: string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString(locale ?? getI18nLocale(), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/**
 * Format relative time (e.g., "2 hours ago")
 */
export function formatRelativeTime(date: string | Date, locale?: string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - d.getTime()) / 1000);

  const rtf = new Intl.RelativeTimeFormat(locale ?? getI18nLocale(), { numeric: 'auto' });

  if (diffInSeconds < 60) {
    return rtf.format(-diffInSeconds, 'second');
  }
  if (diffInSeconds < 3600) {
    return rtf.format(-Math.floor(diffInSeconds / 60), 'minute');
  }
  if (diffInSeconds < 86400) {
    return rtf.format(-Math.floor(diffInSeconds / 3600), 'hour');
  }
  if (diffInSeconds < 2592000) {
    return rtf.format(-Math.floor(diffInSeconds / 86400), 'day');
  }
  if (diffInSeconds < 31536000) {
    return rtf.format(-Math.floor(diffInSeconds / 2592000), 'month');
  }
  return rtf.format(-Math.floor(diffInSeconds / 31536000), 'year');
}

/**
 * Get theme from localStorage or system preference
 */
export function getInitialTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem('theme');
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Set theme and persist to localStorage
 */
export function setTheme(theme: 'light' | 'dark'): void {
  localStorage.setItem('theme', theme);
  document.documentElement.setAttribute('data-theme', theme);

  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

/**
 * Clamp a number between min and max
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Check if value is not null or undefined
 */
export function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Get random color from canvas palette
 */
export function getRandomCanvasColor(): '1' | '2' | '3' | '4' | '5' | '6' {
  const colors = ['1', '2', '3', '4', '5', '6'] as const;
  return colors[Math.floor(Math.random() * colors.length)] as '1' | '2' | '3' | '4' | '5' | '6';
}

/**
 * #561: Format price in KRW — single source for payment/subscription formatting
 */
export function formatPriceKrw(price: number): string {
  return new Intl.NumberFormat(getI18nLocale(), {
    style: 'currency',
    currency: 'KRW',
    maximumFractionDigits: 0,
  }).format(price);
}

/**
 * #820: Format seconds to MM:SS — shared across meeting components
 */
export function formatSecondsToMMSS(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
