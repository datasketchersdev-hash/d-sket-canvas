import { SpeechLanguage } from '../../../entities/user.entity';

/**
 * Maps Accept-Language primary subtag to SpeechLanguage enum.
 * Only the languages supported by the Whisper STT service are mapped.
 */
const LANG_MAP: Record<string, SpeechLanguage> = {
  ko: SpeechLanguage.KO,
  en: SpeechLanguage.EN,
  ja: SpeechLanguage.JA,
};

/**
 * Infer SpeechLanguage from an Accept-Language header value or locale string.
 *
 * Parses the first (highest-priority) language tag:
 *   "ko-KR,ko;q=0.9,en-US;q=0.8" → SpeechLanguage.KO
 *   "en-US,en;q=0.9"              → SpeechLanguage.EN
 *   "ja"                           → SpeechLanguage.JA
 *   undefined / unrecognised       → SpeechLanguage.KO (fallback)
 *
 * @param acceptLanguage - Value of the Accept-Language HTTP header,
 *   or a Google-profile locale string (e.g. "ko", "en", "ja-JP").
 */
export function inferSpeechLanguage(acceptLanguage?: string | null): SpeechLanguage {
  if (!acceptLanguage) return SpeechLanguage.KO;

  // Take the first entry (highest priority), strip quality value and whitespace
  const primary = acceptLanguage.split(',')[0]?.split(';')[0]?.trim().toLowerCase() ?? '';

  // Strip region subtag: "ko-KR" → "ko"
  const langCode = primary.split('-')[0] ?? '';

  return LANG_MAP[langCode] ?? SpeechLanguage.KO;
}
