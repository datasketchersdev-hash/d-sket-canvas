/**
 * maskCardNumber unit tests (#1149 PCI-DSS)
 *
 * Covers:
 *   - Standard 16-digit card: BIN6 + *** + TAIL4
 *   - 15-digit (Amex): BIN6 + ***** + TAIL4
 *   - Short card (< 10 digits): fully masked
 *   - Exact 10-digit: BIN6 + 0 middle chars + TAIL4
 *   - Hyphenated input: hyphens stripped before masking
 *   - Spaced input: spaces stripped before masking
 *   - Already-masked input (idempotent): asterisks stripped, re-normalised
 *   - Empty / null / undefined: empty string returned
 *   - Non-digit-only input: empty string returned
 */

import { maskCardNumber } from '../card-mask.util';

describe('maskCardNumber', () => {
  // ── Standard formats ────────────────────────────────────────────────────────

  it('masks a 16-digit card: first 6 + 6 asterisks + last 4', () => {
    expect(maskCardNumber('4330123412341234')).toBe('433012******1234');
  });

  it('masks a 15-digit Amex card: first 6 + 5 asterisks + last 4', () => {
    expect(maskCardNumber('378282246310005')).toBe('378282*****0005');
  });

  it('masks a 19-digit card: first 6 + 9 asterisks + last 4', () => {
    expect(maskCardNumber('6011000990139424001')).toBe('601100*********4001');
  });

  // ── Boundary: exactly BIN_LEN + TAIL_LEN digits ────────────────────────────

  it('10-digit input: 6 BIN + 0 middle + 4 tail', () => {
    expect(maskCardNumber('1234567890')).toBe('123456' + '' + '7890');
  });

  // ── Short inputs (< 10 digits): fully masked ────────────────────────────────

  it('fully masks 9-digit input', () => {
    expect(maskCardNumber('123456789')).toBe('*'.repeat(9));
  });

  it('fully masks 1-digit input', () => {
    expect(maskCardNumber('4')).toBe('*');
  });

  // ── Normalisation: strip spaces and hyphens ────────────────────────────────

  it('strips hyphens before masking', () => {
    expect(maskCardNumber('4111-1111-1111-1111')).toBe('411111******1111');
  });

  it('strips spaces before masking', () => {
    expect(maskCardNumber('4111 1111 1111 1111')).toBe('411111******1111');
  });

  it('strips mixed spaces and hyphens', () => {
    expect(maskCardNumber('4111 1111-1111 1111')).toBe('411111******1111');
  });

  // ── Idempotency: already-masked input ─────────────────────────────────────

  it('is idempotent: already-masked TossPayments format re-normalised', () => {
    // TossPayments delivers "449300******1234" — digits = 4493001234 (10 digits)
    const alreadyMasked = '449300******1234';
    const result = maskCardNumber(alreadyMasked);
    // After stripping '*': digits = "4493001234" (10 chars) → BIN6 + 0 mid + TAIL4
    expect(result).toBe('449300' + '' + '1234');
  });

  it('is stable from second application: maskCardNumber(maskCardNumber(x)) === maskCardNumber(x)', () => {
    // TossPayments delivers pre-masked numbers like "449300******1234".
    // After one pass those become "4493001234" (10 digits, 0 middle).
    // A second pass on that 10-digit string is stable.
    const alreadyMaskedByToss = '449300******1234';
    const once = maskCardNumber(alreadyMaskedByToss); // "4493001234"
    const twice = maskCardNumber(once); // "4493001234"
    expect(once).toBe(twice);
  });

  // ── Empty / null / undefined ───────────────────────────────────────────────

  it('returns empty string for empty string', () => {
    expect(maskCardNumber('')).toBe('');
  });

  it('returns empty string for null', () => {
    expect(maskCardNumber(null)).toBe('');
  });

  it('returns empty string for undefined', () => {
    expect(maskCardNumber(undefined)).toBe('');
  });

  it('returns empty string for whitespace-only input', () => {
    expect(maskCardNumber('   ')).toBe('');
  });

  it('returns empty string for asterisk-only input', () => {
    expect(maskCardNumber('****')).toBe('');
  });

  // ── BIN and tail values are preserved exactly ──────────────────────────────

  it('preserves the first 6 digits exactly', () => {
    const result = maskCardNumber('5200828282828210');
    expect(result.startsWith('520082')).toBe(true);
  });

  it('preserves the last 4 digits exactly', () => {
    const result = maskCardNumber('5200828282828210');
    expect(result.endsWith('8210')).toBe(true);
  });

  it('middle section contains only asterisks', () => {
    const result = maskCardNumber('5200828282828210');
    // "520082" + middle + "8210" — middle should be all '*'
    const middle = result.slice(6, result.length - 4);
    expect(middle).toMatch(/^\*+$/);
  });
});
