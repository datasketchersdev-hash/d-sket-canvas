/**
 * PronounFallbackService (#1104)
 *
 * Detects demonstrative/anaphoric pronouns in transcript chunks.
 * When detected, the pipeline should boost recently-accessed nodes
 * (working set) since the speaker is likely referring to them.
 *
 * Language detection: simple CJK-ratio heuristic (no external libs).
 * Patterns cover the most common meeting-context demonstratives per language.
 */

import { Injectable } from '@nestjs/common';

/** Result of pronoun detection. */
export interface PronounDetectionResult {
  /** True if any demonstrative/anaphoric expression was found. */
  detected: boolean;
  /** Detected language group (best-guess). */
  language: 'ko' | 'ja' | 'zh' | 'en' | 'unknown';
  /** All matched expressions. */
  matches: string[];
}

/** Per-language demonstrative patterns. */
const PATTERNS: Record<string, RegExp> = {
  ko: /그거|아까|이\s*부분|그것|이거|저거|그\s*노드|방금\s*말한|아까\s*말한|저것|그게|이게|거기|여기/gi,
  ja: /あれ|それ|さっき|この\s*部分|そこ|ここ|その\s*ノード|先ほど|さっき\s*言った/gi,
  zh: /那个|这个|刚才|刚刚|那里|这里|刚说的|那边|这边/gi,
  en: /\bthat\b|\bthis one\b|\bearlier\b|\bthe one\b|\bjust mentioned\b|\bprevious\b|\bwhat I said\b/gi,
};

@Injectable()
export class PronounFallbackService {
  /**
   * Detect demonstrative/anaphoric pronouns in the transcript.
   * Tries all language patterns and returns the result for the language
   * with the most matches (or 'unknown' if none matched).
   */
  detect(transcript: string): PronounDetectionResult {
    if (!transcript?.trim()) {
      return { detected: false, language: 'unknown', matches: [] };
    }

    // Detect dominant language from character set
    const guessedLang = this.guessLanguage(transcript);

    // Try guessed language first, then all others, accumulate matches
    const allMatches: string[] = [];
    let detectedLang: PronounDetectionResult['language'] = 'unknown';

    // Check guessed language first (most relevant)
    const guessedPattern = guessedLang === 'unknown' ? undefined : PATTERNS[guessedLang];
    if (guessedPattern) {
      const m = transcript.match(guessedPattern) ?? [];
      if (m.length) {
        allMatches.push(...m);
        detectedLang = guessedLang;
      }
    }

    // Also check en (mixed meetings often switch to English)
    const englishPattern = PATTERNS.en;
    if (guessedLang !== 'en' && englishPattern) {
      const m = transcript.match(englishPattern) ?? [];
      if (m.length) {
        allMatches.push(...m);
        if (detectedLang === 'unknown') detectedLang = 'en';
      }
    }

    return {
      detected: allMatches.length > 0,
      language: detectedLang,
      matches: [...new Set(allMatches)], // deduplicate
    };
  }

  // ============================================================================
  // Language detection
  // ============================================================================

  private guessLanguage(text: string): 'ko' | 'ja' | 'zh' | 'en' | 'unknown' {
    const total = text.length;
    if (total === 0) return 'unknown';

    const koCount = (text.match(/[\uAC00-\uD7A3]/g) ?? []).length;
    const jaCount = (text.match(/[\u3040-\u30FF]/g) ?? []).length;
    const zhCount = (text.match(/[\u4E00-\u9FFF]/g) ?? []).length;
    const latinCount = (text.match(/[a-zA-Z]/g) ?? []).length;

    const ratios = {
      ko: koCount / total,
      ja: jaCount / total,
      zh: zhCount / total,
      en: latinCount / total,
    };

    const best = Object.entries(ratios).sort((a, b) => b[1] - a[1])[0];
    if (!best) return 'unknown';
    if (best[1] < 0.05) return 'unknown';
    return best[0] as PronounDetectionResult['language'];
  }
}
