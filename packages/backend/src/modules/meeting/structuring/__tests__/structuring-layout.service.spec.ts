/**
 * Unit tests for estimateNodeSize (#1196)
 *
 * Verifies the label-based dynamic node size estimation:
 *   width  = max(200, sumCharWidths(label) + 40)
 *   height = max(80,  lineCount × 24 + 40)
 *   Korean chars count 16 px, ASCII/other chars count 8 px.
 */
import { estimateNodeSize } from '../structuring-layout.service';

describe('estimateNodeSize', () => {
  describe('empty / missing labels', () => {
    it('returns minimum size for undefined', () => {
      expect(estimateNodeSize(undefined)).toEqual({ width: 200, height: 80 });
    });

    it('returns minimum size for empty string', () => {
      expect(estimateNodeSize('')).toEqual({ width: 200, height: 80 });
    });

    it('returns minimum size for whitespace-only string', () => {
      expect(estimateNodeSize('   ')).toEqual({ width: 200, height: 80 });
    });
  });

  describe('ASCII-only labels', () => {
    it('clamps short label to minimum width', () => {
      // "Hi" → 2 × 8px = 16px + 40px padding = 56px < 200px minimum
      const { width, height } = estimateNodeSize('Hi');
      expect(width).toBe(200);
      expect(height).toBe(80);
    });

    it('computes correct width for longer label', () => {
      // 21 ASCII chars + 40 padding = 21×8 + 40 = 168+40 = 208px > 200px
      const label = 'abcdefghijklmnopqrstu'; // 21 chars
      const { width } = estimateNodeSize(label);
      expect(width).toBe(21 * 8 + 40); // 208
    });

    it('clamps height to minimum for single line', () => {
      const { height } = estimateNodeSize('single line');
      expect(height).toBe(80); // 1 × 24 + 40 = 64 < 80
    });

    it('grows height for multi-line label', () => {
      // 3 lines: 3 × 24 + 40 = 112 > 80
      const { height } = estimateNodeSize('line1\nline2\nline3');
      expect(height).toBe(3 * 24 + 40); // 112
    });
  });

  describe('Korean labels', () => {
    it('Korean characters count 16 px each', () => {
      // "안녕" → 2 × 16 = 32 + 40 = 72 < 200 → clamped
      const { width } = estimateNodeSize('안녕');
      expect(width).toBe(200);
    });

    it('longer Korean label exceeds minimum width', () => {
      // 11 Korean chars × 16px + 40 = 176 + 40 = 216 > 200
      const label = '가나다라마바사아자차카'; // 11 chars
      const { width } = estimateNodeSize(label);
      expect(width).toBe(11 * 16 + 40); // 216
    });
  });

  describe('mixed Korean + ASCII labels', () => {
    it('mixes Korean (16px) and ASCII (8px) correctly', () => {
      // "ABC안녕" → 3×8 + 2×16 = 24+32 = 56 + 40 = 96 < 200 → clamped
      const { width } = estimateNodeSize('ABC안녕');
      expect(width).toBe(200);
    });

    it('wider mixed label exceeds minimum', () => {
      // 10 ASCII (80px) + 10 Korean (160px) = 240 + 40 = 280
      const label = 'ABCDEFGHIJ' + '가나다라마바사아자차';
      const { width } = estimateNodeSize(label);
      expect(width).toBe(10 * 8 + 10 * 16 + 40); // 280
    });
  });

  describe('width uses widest line for multi-line labels', () => {
    it('picks max line width across lines', () => {
      // line1: 5 ASCII = 40px; line2: 20 ASCII = 160px; line3: 3 ASCII = 24px
      const label = 'short\n' + 'a'.repeat(20) + '\nhi';
      const { width, height } = estimateNodeSize(label);
      expect(width).toBe(20 * 8 + 40); // 200 (exactly at min)
      expect(height).toBe(3 * 24 + 40); // 112
    });

    it('ignores empty lines in line count', () => {
      // "line1\n\nline2" → filter(l => l.length > 0) → 2 lines
      const { height } = estimateNodeSize('line1\n\nline2');
      expect(height).toBe(2 * 24 + 40); // 88
    });
  });
});
