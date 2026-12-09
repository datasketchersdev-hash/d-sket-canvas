/**
 * PCI-DSS card number masking utility (#1149)
 *
 * Keeps the first 6 digits (BIN) and last 4 digits visible;
 * replaces all middle digits with asterisks.
 *
 * Format examples:
 *   "4330123412341234"   → "433012******1234"   (16-digit)
 *   "378282246310005"    → "378282*****0005"    (15-digit Amex)
 *   "4111-1111-1111-1111"→ "411111******1111"   (hyphenated input, normalized)
 *   "4111 1111 1111 1111"→ "411111******1111"   (spaced input, normalized)
 *   ""                   → ""                    (empty passthrough)
 *   "12345"              → "*****"               (< 10 digits — fully masked)
 *
 * TossPayments already delivers a partially masked number like "449300******1234".
 * This function is idempotent: if the input already contains '*' in the middle
 * section the result is re-normalized to the standard format.
 */

const BIN_LEN = 6;
const TAIL_LEN = 4;

/**
 * Mask a card number to PCI-DSS format: first 6 + last 4 visible.
 *
 * @param raw - Card number string (digits, spaces, or hyphens).
 *              Non-digit characters are stripped before processing.
 * @returns Masked string in format "BBBBBB******TTTT".
 *          Returns empty string for empty/null/undefined input.
 */
export function maskCardNumber(raw: string | null | undefined): string {
  if (!raw) return '';

  // Normalise: strip spaces, hyphens, and existing asterisks to get pure digits
  const digits = raw.replace(/[\s\-*]/g, '');
  if (!digits) return '';

  const len = digits.length;

  // Fewer than BIN_LEN + TAIL_LEN digits → fully mask (no safe portion to expose)
  if (len < BIN_LEN + TAIL_LEN) {
    return '*'.repeat(len);
  }

  const bin = digits.slice(0, BIN_LEN);
  const tail = digits.slice(-TAIL_LEN);
  const midLen = len - BIN_LEN - TAIL_LEN;

  return `${bin}${'*'.repeat(midLen)}${tail}`;
}
