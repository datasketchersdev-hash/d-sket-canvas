import { parseAcceptLanguage } from '../language.util';

describe('parseAcceptLanguage', () => {
  it('returns ko for undefined header', () => {
    expect(parseAcceptLanguage(undefined)).toBe('ko');
  });

  it('returns ko for empty string', () => {
    expect(parseAcceptLanguage('')).toBe('ko');
  });

  it('matches exact supported languages', () => {
    expect(parseAcceptLanguage('en')).toBe('en');
    expect(parseAcceptLanguage('ko')).toBe('ko');
    expect(parseAcceptLanguage('ja')).toBe('ja');
    expect(parseAcceptLanguage('zh')).toBe('zh');
  });

  it('matches zh-CN and zh-TW as zh', () => {
    expect(parseAcceptLanguage('zh-CN')).toBe('zh');
    expect(parseAcceptLanguage('zh-TW')).toBe('zh');
    expect(parseAcceptLanguage('zh-Hans')).toBe('zh');
  });

  it('respects q-factor priority', () => {
    expect(parseAcceptLanguage('zh-CN,zh;q=0.9,en;q=0.8,ko;q=0.7')).toBe('zh');
    expect(parseAcceptLanguage('en;q=0.9,zh;q=0.5,ko;q=0.1')).toBe('en');
  });

  it('falls back to ko for unsupported language', () => {
    expect(parseAcceptLanguage('fr,de;q=0.9')).toBe('ko');
  });

  it('picks first supported language when multiple candidates', () => {
    expect(parseAcceptLanguage('fr;q=0.9,ja;q=0.8')).toBe('ja');
  });
});
