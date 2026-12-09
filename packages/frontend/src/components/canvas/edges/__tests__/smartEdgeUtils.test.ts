/**
 * Smart Edge Utility Tests
 *
 * Covers pure functions in smartEdgeUtils.ts:
 *   1. angleToSide — sector mapping for all quadrants + boundary values
 *   2. nodeCenter  — center-point calculation with various dimension sources
 *   3. getHandleXY — handle coordinate on each face
 *   4. getSmartHandleSides — end-to-end side selection for common layouts
 */

import { describe, it, expect } from 'vitest';
import { Position, type Node } from '@xyflow/react';

import {
  angleToSide,
  nodeCenter,
  getHandleXY,
  getDecisionTreeHandleSides,
  getSmartHandleSides,
  SIDE_TO_POSITION,
} from '../smartEdgeUtils';

// ── Fixtures ─────────────────────────────────────────────────────────────────

/** Creates a minimal Node with measured dimensions. */
function node(x: number, y: number, w = 100, h = 60): Node {
  return {
    id: 'n',
    position: { x, y },
    data: {},
    measured: { width: w, height: h },
  } as Node;
}

/** Creates a minimal Node using node.width / node.height (pre-measurement). */
function nodeWithWidthProp(x: number, y: number, w = 100, h = 60): Node {
  return {
    id: 'n',
    position: { x, y },
    data: {},
    width: w,
    height: h,
  } as Node;
}

/** Creates a minimal Node with no dimension info at all (uses defaults). */
function nodeNoDimensions(x: number, y: number): Node {
  return {
    id: 'n',
    position: { x, y },
    data: {},
  } as Node;
}

// ── angleToSide ──────────────────────────────────────────────────────────────

describe('angleToSide', () => {
  // Cardinal directions
  it('0° → right', () => expect(angleToSide(0)).toBe('right'));
  it('90° → bottom', () => expect(angleToSide(90)).toBe('bottom'));
  it('-90° → top', () => expect(angleToSide(-90)).toBe('top'));
  it('180° → left', () => expect(angleToSide(180)).toBe('left'));
  it('-180° → left', () => expect(angleToSide(-180)).toBe('left'));

  // Sector interiors
  it('30° → right', () => expect(angleToSide(30)).toBe('right'));
  it('-30° → right', () => expect(angleToSide(-30)).toBe('right'));
  it('60° → bottom', () => expect(angleToSide(60)).toBe('bottom'));
  it('120° → bottom', () => expect(angleToSide(120)).toBe('bottom'));
  it('-60° → top', () => expect(angleToSide(-60)).toBe('top'));
  it('-120° → top', () => expect(angleToSide(-120)).toBe('top'));
  it('160° → left', () => expect(angleToSide(160)).toBe('left'));
  it('-160° → left', () => expect(angleToSide(-160)).toBe('left'));

  // Exact boundary values
  it('-45° (right sector lower bound) → right', () => expect(angleToSide(-45)).toBe('right'));
  it('44.9° → right', () => expect(angleToSide(44.9)).toBe('right'));
  it('45° (bottom sector lower bound) → bottom', () => expect(angleToSide(45)).toBe('bottom'));
  it('134.9° → bottom', () => expect(angleToSide(134.9)).toBe('bottom'));
  it('135° (left sector lower bound) → left', () => expect(angleToSide(135)).toBe('left'));
  it('-135° (top sector lower bound) → top', () => expect(angleToSide(-135)).toBe('top'));
  it('-44.9° → right', () => expect(angleToSide(-44.9)).toBe('right'));
});

// ── nodeCenter ───────────────────────────────────────────────────────────────

describe('nodeCenter', () => {
  it('uses measured dimensions when available', () => {
    const n = node(100, 200, 80, 40);
    expect(nodeCenter(n)).toEqual({ cx: 140, cy: 220 });
  });

  it('falls back to node.width / node.height when measured is absent', () => {
    const n = nodeWithWidthProp(0, 0, 120, 60);
    expect(nodeCenter(n)).toEqual({ cx: 60, cy: 30 });
  });

  it('uses 150×50 defaults when no dimensions available', () => {
    const n = nodeNoDimensions(0, 0);
    expect(nodeCenter(n)).toEqual({ cx: 75, cy: 25 });
  });

  it('includes node position offset', () => {
    const n = node(50, 100, 100, 60);
    expect(nodeCenter(n)).toEqual({ cx: 100, cy: 130 });
  });
});

// ── getHandleXY ──────────────────────────────────────────────────────────────

describe('getHandleXY', () => {
  // Node at (100, 200), 100×60
  const n = node(100, 200, 100, 60);

  it('top handle is at horizontal center, top edge', () => {
    expect(getHandleXY(n, 'top')).toEqual({ x: 150, y: 200 });
  });

  it('bottom handle is at horizontal center, bottom edge', () => {
    expect(getHandleXY(n, 'bottom')).toEqual({ x: 150, y: 260 });
  });

  it('left handle is at left edge, vertical center', () => {
    expect(getHandleXY(n, 'left')).toEqual({ x: 100, y: 230 });
  });

  it('right handle is at right edge, vertical center', () => {
    expect(getHandleXY(n, 'right')).toEqual({ x: 200, y: 230 });
  });

  it('works with node at origin', () => {
    const origin = node(0, 0, 100, 60);
    expect(getHandleXY(origin, 'right')).toEqual({ x: 100, y: 30 });
    expect(getHandleXY(origin, 'bottom')).toEqual({ x: 50, y: 60 });
  });
});

// ── getSmartHandleSides ───────────────────────────────────────────────────────

describe('getSmartHandleSides', () => {
  // Helper: two nodes placed at predictable relative positions
  //   source at (0, 0) 100×60  → center: (50, 30)

  it('target directly to the right → source:right, target:left', () => {
    const src = node(0, 0);
    const tgt = node(300, 0);
    expect(getSmartHandleSides(src, tgt)).toEqual({
      sourceSide: 'right',
      targetSide: 'left',
    });
  });

  it('target directly to the left → source:left, target:right', () => {
    const src = node(300, 0);
    const tgt = node(0, 0);
    expect(getSmartHandleSides(src, tgt)).toEqual({
      sourceSide: 'left',
      targetSide: 'right',
    });
  });

  it('target directly below → source:bottom, target:top', () => {
    const src = node(0, 0);
    const tgt = node(0, 300);
    expect(getSmartHandleSides(src, tgt)).toEqual({
      sourceSide: 'bottom',
      targetSide: 'top',
    });
  });

  it('target directly above → source:top, target:bottom', () => {
    const src = node(0, 300);
    const tgt = node(0, 0);
    expect(getSmartHandleSides(src, tgt)).toEqual({
      sourceSide: 'top',
      targetSide: 'bottom',
    });
  });

  it('target diagonally down-right (45°) → source:bottom, target:top', () => {
    // atan2 of equal dx/dy is exactly 45° → bottom sector (≥45)
    const src = node(0, 0, 0, 0);   // zero-size for clean center at (0,0)
    const tgt = node(100, 100, 0, 0);
    const result = getSmartHandleSides(src, tgt);
    expect(result.sourceSide).toBe('bottom');
    expect(result.targetSide).toBe('top');
  });

  it('target diagonally up-right (−45°) → source:right, target:left', () => {
    // atan2(-100, 100) ≈ −45° → right sector (≥−45)
    const src = node(0, 100, 0, 0);
    const tgt = node(100, 0, 0, 0);
    const result = getSmartHandleSides(src, tgt);
    expect(result.sourceSide).toBe('right');
    expect(result.targetSide).toBe('left');
  });

  it('source and target sides are always opposite faces', () => {
    const opposites: Record<string, string> = {
      right: 'left',
      left: 'right',
      top: 'bottom',
      bottom: 'top',
    };

    // Test several random positions
    const cases: [Node, Node][] = [
      [node(0, 0), node(200, 50)],
      [node(100, 100), node(0, 300)],
      [node(500, 0), node(0, 200)],
      [node(0, 0), node(0, 400)],
    ];

    for (const [src, tgt] of cases) {
      const { sourceSide, targetSide } = getSmartHandleSides(src, tgt);
      expect(targetSide).toBe(opposites[sourceSide]);
    }
  });
});

// ── getDecisionTreeHandleSides ───────────────────────────────────────────────

describe('getDecisionTreeHandleSides', () => {
  it('uses bottom-to-top when the child is mostly below the parent', () => {
    const src = node(0, 0);
    const tgt = node(20, 220);

    expect(getDecisionTreeHandleSides(src, tgt)).toEqual({
      sourceSide: 'bottom',
      targetSide: 'top',
    });
  });

  it('uses right-to-left when the child is on the right branch', () => {
    const src = node(0, 0);
    const tgt = node(320, 40);

    expect(getDecisionTreeHandleSides(src, tgt)).toEqual({
      sourceSide: 'right',
      targetSide: 'left',
    });
  });

  it('uses left-to-right when the child is on the left branch', () => {
    const src = node(320, 0);
    const tgt = node(0, 40);

    expect(getDecisionTreeHandleSides(src, tgt)).toEqual({
      sourceSide: 'left',
      targetSide: 'right',
    });
  });

  it('never exits a decision-tree parent through the top side', () => {
    const src = node(0, 200);
    const tgt = node(0, 0);

    expect(getDecisionTreeHandleSides(src, tgt).sourceSide).toBe('right');
  });
});

// ── SIDE_TO_POSITION ─────────────────────────────────────────────────────────

describe('SIDE_TO_POSITION', () => {
  it('maps all four sides to the correct Position enum values', () => {
    expect(SIDE_TO_POSITION.top).toBe(Position.Top);
    expect(SIDE_TO_POSITION.right).toBe(Position.Right);
    expect(SIDE_TO_POSITION.bottom).toBe(Position.Bottom);
    expect(SIDE_TO_POSITION.left).toBe(Position.Left);
  });
});
