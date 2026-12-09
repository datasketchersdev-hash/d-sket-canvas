/**
 * sseSchema.test.ts — #1160 wire-level SSE schema 검증
 *
 * BE는 canvas-json.utils.ts:214,219에서 fromNode/toNode 필드로 엣지를 전송.
 * FE schema가 source/target만 허용하면 Zod parse 실패 → 엣지 드롭.
 *
 * 모든 테스트는 BE 실제 wire format 기준으로 작성.
 */

import { describe, it, expect } from 'vitest';
import { sseEventSchema } from '../sseSchema';

// ── BE wire format fixtures ───────────────────────────────────────────────────

/** BE가 보내는 실제 edge SSE 이벤트 (fromNode/toNode) */
const wireEdgeEvent = {
  type: 'edge',
  seq: 1,
  edge: {
    id: 'edge-1',
    fromNode: 'node-a',
    toNode: 'node-b',
    fromSide: 'right',
    toSide: 'left',
    color: '#aabbcc',
  },
};

/** source/target 형식 (정규화된 FE 내부 포맷 — 하위 호환) */
const normalizedEdgeEvent = {
  type: 'edge',
  seq: 2,
  edge: {
    id: 'edge-2',
    source: 'node-a',
    target: 'node-b',
  },
};

/** 혼합: fromNode+source 둘 다 있는 경우 */
const mixedEdgeEvent = {
  type: 'edge',
  seq: 3,
  edge: {
    id: 'edge-3',
    fromNode: 'node-x',
    toNode: 'node-y',
    source: 'node-x',
    target: 'node-y',
  },
};

/** complete 이벤트 — edges 배열에 fromNode/toNode */
const wireCompleteEvent = {
  type: 'complete',
  result: {
    nodes: [
      { id: 'node-a', position: { x: 0, y: 0 }, type: 'text' },
    ],
    edges: [
      {
        id: 'edge-1',
        fromNode: 'node-a',
        toNode: 'node-b',
        fromSide: 'right',
      },
    ],
  },
};

/** catchup 이벤트 — catchupEdges에 fromNode/toNode */
const wireCatchupEvent = {
  type: 'catchup',
  seq: 5,
  catchupNodes: [{ id: 'node-a', position: { x: 0, y: 0 } }],
  catchupEdges: [
    { id: 'edge-1', fromNode: 'node-a', toNode: 'node-b' },
  ],
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('sseEventSchema — BE wire format (fromNode/toNode)', () => {
  it('1. edge event with fromNode/toNode parses successfully', () => {
    const result = sseEventSchema.safeParse(wireEdgeEvent);
    expect(result.success, JSON.stringify(result)).toBe(true);
  });

  it('2. parsed edge has source/target set from fromNode/toNode', () => {
    const result = sseEventSchema.safeParse(wireEdgeEvent);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const edge = (result.data as { edge: { source: string; target: string } }).edge;
    expect(edge.source).toBe('node-a');
    expect(edge.target).toBe('node-b');
  });

  it('3. edge event with source/target (legacy format) still parses', () => {
    const result = sseEventSchema.safeParse(normalizedEdgeEvent);
    expect(result.success, JSON.stringify(result)).toBe(true);
  });

  it('4. mixed edge (fromNode + source) parses and source is preserved', () => {
    const result = sseEventSchema.safeParse(mixedEdgeEvent);
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (!result.success) return;
    const edge = (result.data as { edge: { source: string; target: string } }).edge;
    expect(edge.source).toBe('node-x');
    expect(edge.target).toBe('node-y');
  });

  it('5. complete event with fromNode/toNode edges parses successfully', () => {
    const result = sseEventSchema.safeParse(wireCompleteEvent);
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (!result.success) return;
    const edges = (result.data as { result: { edges: Array<{ source: string; target: string }> } }).result.edges;
    expect(edges[0].source).toBe('node-a');
    expect(edges[0].target).toBe('node-b');
  });

  it('6. catchup event with fromNode/toNode edges parses successfully', () => {
    const result = sseEventSchema.safeParse(wireCatchupEvent);
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (!result.success) return;
    const edges = (result.data as { catchupEdges: Array<{ source: string; target: string }> }).catchupEdges;
    expect(edges[0].source).toBe('node-a');
    expect(edges[0].target).toBe('node-b');
  });

  it('7. edge missing both fromNode/toNode AND source/target → parse fails', () => {
    const invalid = {
      type: 'edge',
      seq: 99,
      edge: { id: 'edge-bad', color: 'red' },
    };
    const result = sseEventSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('8. extra BE fields (fromSide, toSide, color) pass through via passthrough()', () => {
    const result = sseEventSchema.safeParse(wireEdgeEvent);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const edge = result.data as { edge: Record<string, unknown> };
    expect(edge.edge.fromSide).toBe('right');
    expect(edge.edge.toSide).toBe('left');
    expect(edge.edge.color).toBe('#aabbcc');
  });
});
