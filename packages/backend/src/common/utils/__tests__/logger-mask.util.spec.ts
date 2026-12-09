/**
 * #1132: Logger mask utility unit tests.
 */
import { maskApiKey, hashUserInput, summarizeText, maskObject } from '../logger-mask.util';

describe('logger-mask.util', () => {
  describe('maskApiKey', () => {
    it('returns <empty> for null/undefined/empty', () => {
      expect(maskApiKey(null)).toBe('<empty>');
      expect(maskApiKey(undefined)).toBe('<empty>');
      expect(maskApiKey('')).toBe('<empty>');
    });

    it('returns <short> + length for keys under 12 chars', () => {
      expect(maskApiKey('abc123')).toBe('<short> (len=6)');
    });

    it('exposes only first 4 + last 4 chars for normal keys', () => {
      const key = 'sk-ant-api03-AbCdEfGhIjKlMnOp';
      const out = maskApiKey(key);
      expect(out).toContain('sk-a');
      expect(out).toContain('MnOp');
      expect(out).not.toContain('AbCdEfGhIjKl');
      expect(out).toContain(`(len=${key.length})`);
    });
  });

  describe('hashUserInput', () => {
    it('returns deterministic hash for same input', () => {
      const a = hashUserInput('hello world');
      const b = hashUserInput('hello world');
      expect(a).toBe(b);
    });

    it('returns different hash for different input', () => {
      expect(hashUserInput('a')).not.toBe(hashUserInput('b'));
    });

    it('does not include the original text', () => {
      const secret = 'my-very-secret-prompt';
      const out = hashUserInput(secret);
      expect(out).not.toContain(secret);
      expect(out).toContain('sha256:');
      expect(out).toContain(`(len=${secret.length})`);
    });

    it('handles null and empty', () => {
      expect(hashUserInput(null)).toBe('<null>');
      expect(hashUserInput('')).toBe('<empty>');
    });
  });

  describe('summarizeText', () => {
    it('returns text as-is when under maxChars', () => {
      expect(summarizeText('short', 80)).toBe('short');
    });

    it('truncates and appends overflow length', () => {
      const text = 'a'.repeat(200);
      const out = summarizeText(text, 50);
      expect(out).toContain('a'.repeat(50));
      expect(out).toContain('[+150 chars]');
    });
  });

  describe('maskObject', () => {
    it('masks default sensitive keys', () => {
      const out = maskObject({
        userId: 'u1',
        apiKey: 'sk-secret',
        password: 'p@ss',
        token: 't0k',
        normal: 'visible',
      });
      expect(out.userId).toBe('u1');
      expect(out.normal).toBe('visible');
      expect(out.apiKey).toContain('<masked');
      expect(out.password).toContain('<masked');
      expect(out.token).toContain('<masked');
    });

    it('respects extraKeys', () => {
      const out = maskObject({ customSecret: 'value', visible: 'ok' }, ['customSecret']);
      expect(out.customSecret).toContain('<masked');
      expect(out.visible).toBe('ok');
    });

    it('is case-insensitive for sensitive keys', () => {
      const out = maskObject({ APIKEY: 'sk', Password: 'p' });
      expect(out.APIKEY).toContain('<masked');
      expect(out.Password).toContain('<masked');
    });
  });
});
