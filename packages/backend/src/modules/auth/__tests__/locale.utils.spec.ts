import { inferSpeechLanguage } from '../utils/locale.utils';
import { SpeechLanguage } from '../../../entities/user.entity';

describe('inferSpeechLanguage', () => {
  // Korean
  it('returns KO for "ko"', () => expect(inferSpeechLanguage('ko')).toBe(SpeechLanguage.KO));
  it('returns KO for "ko-KR"', () => expect(inferSpeechLanguage('ko-KR')).toBe(SpeechLanguage.KO));
  it('returns KO for full Accept-Language "ko-KR,ko;q=0.9,en-US;q=0.8"', () =>
    expect(inferSpeechLanguage('ko-KR,ko;q=0.9,en-US;q=0.8')).toBe(SpeechLanguage.KO));

  // English
  it('returns EN for "en"', () => expect(inferSpeechLanguage('en')).toBe(SpeechLanguage.EN));
  it('returns EN for "en-US"', () => expect(inferSpeechLanguage('en-US')).toBe(SpeechLanguage.EN));
  it('returns EN for "en-US,en;q=0.9"', () =>
    expect(inferSpeechLanguage('en-US,en;q=0.9')).toBe(SpeechLanguage.EN));

  // Japanese
  it('returns JA for "ja"', () => expect(inferSpeechLanguage('ja')).toBe(SpeechLanguage.JA));
  it('returns JA for "ja-JP"', () => expect(inferSpeechLanguage('ja-JP')).toBe(SpeechLanguage.JA));

  // Fallback to KO for unsupported languages
  it('returns KO for "zh-CN" (unsupported)', () =>
    expect(inferSpeechLanguage('zh-CN')).toBe(SpeechLanguage.KO));
  it('returns KO for "fr"', () => expect(inferSpeechLanguage('fr')).toBe(SpeechLanguage.KO));

  // Edge cases
  it('returns KO for undefined', () =>
    expect(inferSpeechLanguage(undefined)).toBe(SpeechLanguage.KO));
  it('returns KO for null', () => expect(inferSpeechLanguage(null)).toBe(SpeechLanguage.KO));
  it('returns KO for empty string', () => expect(inferSpeechLanguage('')).toBe(SpeechLanguage.KO));
  it('returns KO for whitespace only', () =>
    expect(inferSpeechLanguage('  ')).toBe(SpeechLanguage.KO));

  // Priority: first language wins even if others are supported
  it('uses first language tag (en first → EN, even if ko follows)', () =>
    expect(inferSpeechLanguage('en-US,ko;q=0.9')).toBe(SpeechLanguage.EN));
  it('uses first language tag (ja first → JA)', () =>
    expect(inferSpeechLanguage('ja,en;q=0.8,ko;q=0.7')).toBe(SpeechLanguage.JA));
});
