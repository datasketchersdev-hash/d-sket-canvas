import type { EmailLanguage } from '../email/email.service';

const SUPPORTED_LANGUAGES: EmailLanguage[] = ['ko', 'en', 'ja', 'zh'];
const DEFAULT_LANGUAGE: EmailLanguage = 'ko';

/**
 * Parse Accept-Language header and return the best matching supported language.
 * Falls back to DEFAULT_LANGUAGE if no match found.
 *
 * Supports both exact matches ('zh') and region-subtag matches ('zh-CN', 'zh-TW').
 */
export function parseAcceptLanguage(header: string | undefined): EmailLanguage {
  if (!header) return DEFAULT_LANGUAGE;

  // Parse: "zh-CN,zh;q=0.9,en;q=0.8,ko;q=0.7"
  const tags = header
    .split(',')
    .map(entry => {
      const [tag = '', q] = entry.trim().split(';q=');
      return { tag: tag.trim().toLowerCase(), q: q ? parseFloat(q) : 1.0 };
    })
    .sort((a, b) => b.q - a.q);

  for (const { tag } of tags) {
    // Exact match first
    if (SUPPORTED_LANGUAGES.includes(tag as EmailLanguage)) {
      return tag as EmailLanguage;
    }
    // Language subtag match (e.g. 'zh-cn' → 'zh', 'zh-tw' → 'zh')
    const base = tag.split('-')[0] ?? '';
    if (SUPPORTED_LANGUAGES.includes(base as EmailLanguage)) {
      return base as EmailLanguage;
    }
  }

  return DEFAULT_LANGUAGE;
}
