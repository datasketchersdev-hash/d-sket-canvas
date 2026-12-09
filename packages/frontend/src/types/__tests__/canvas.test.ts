/**
 * canvas.ts type guard tests — EPIC #1312 (G-3)
 */
import { describe, it, expect } from 'vitest';
import { isCanvasNodeType, CANVAS_NODE_TYPES } from '../canvas';

describe('isCanvasNodeType', () => {
  it('알려진 타입은 true', () => {
    for (const t of CANVAS_NODE_TYPES) {
      expect(isCanvasNodeType(t)).toBe(true);
    }
  });

  it('미지원 문자열은 false', () => {
    expect(isCanvasNodeType('unknown')).toBe(false);
    expect(isCanvasNodeType('')).toBe(false);
    expect(isCanvasNodeType('Text')).toBe(false); // case-sensitive
  });

  it('비 문자열은 false', () => {
    expect(isCanvasNodeType(undefined)).toBe(false);
    expect(isCanvasNodeType(null)).toBe(false);
    expect(isCanvasNodeType(42)).toBe(false);
    expect(isCanvasNodeType({})).toBe(false);
  });

  it('narrowing이 작동 — 호출 후 변수가 CanvasNodeType으로 좁아짐', () => {
    const value: unknown = 'flowchart-decision';
    if (isCanvasNodeType(value)) {
      // 타입 시스템 검증 — 컴파일 OK면 통과
      const _check: 'text' | 'flowchart-decision' | 'mindmap-root' | string = value;
      expect(_check).toBe('flowchart-decision');
    } else {
      throw new Error('expected narrow to pass');
    }
  });
});
