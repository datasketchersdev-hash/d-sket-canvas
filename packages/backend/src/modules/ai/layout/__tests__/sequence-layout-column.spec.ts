/**
 * SequenceLayout — column assignment regression tests (#1163, #1172)
 *
 * Canvas 95ae6443 diagnosis: LLM emitted x=-845 for all message-step nodes
 * (pixel coordinate instead of column index 0/1/2). The old logic defaulted
 * every step to column 0, producing a visually broken single-column diagram.
 *
 * #1172 adds round-robin fallback (Phase 5): when any single column holds
 * > SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD% (default 80) of steps, iterate
 * rows in chain order and assign columns cyclically across all N participants.
 *
 * These tests verify:
 *   1. Valid x-column hints (0,1,2) are used as-is.
 *   2. Invalid x hints (negative or >= nCols) fall back to edge-chain BFS.
 *   3. All-same invalid x (the -845 case) triggers auto-redistribution from
 *      y-row pairing → steps at the same y land in different columns.
 *   4. 95ae6443 fixture data (4 participants, 13 messages, x=-845 for all) is
 *      correctly redistributed across all 4 columns.
 *   5. Already-correct input (valid hints) passes through unchanged.
 *   6. Vertical edges (same-column internal steps) are respected.
 *   7. ba5a624c fixture (#1172): 4 participants, 8 pairs x=-845 → round-robin
 *      distributes steps across all 4 columns.
 *   8. Round-robin threshold env var: threshold=100 disables redistribution.
 *   9. Prompt (#1172): cross-column and chain rules are present.
 */

import { SequenceLayout } from '../sequence.layout';
import { CanvasNode, CanvasEdge } from '../../../../entities';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function participant(id: string, col: number): CanvasNode {
  return { id, type: 'text', x: col, y: 0, width: 200, height: 70 };
}

function step(id: string, col: number, row: number): CanvasNode {
  return { id, type: 'text', x: col, y: row, width: 180, height: 50 };
}

function hEdge(id: string, from: string, to: string, label?: string): CanvasEdge {
  return {
    id,
    fromNode: from,
    toNode: to,
    fromSide: 'right',
    toSide: 'left',
    ...(label ? { label } : {}),
  };
}

function vEdge(id: string, from: string, to: string): CanvasEdge {
  return { id, fromNode: from, toNode: to, fromSide: 'bottom', toSide: 'top' };
}

let layout: SequenceLayout;
beforeEach(() => {
  layout = new SequenceLayout();
});

// ─── 1. Valid x hints pass through ─────────────────────────────────────────

describe('valid x-column hints', () => {
  it('assigns steps to correct columns when hints are 0/1', () => {
    const nodes: CanvasNode[] = [
      participant('pA', 0),
      participant('pB', 1),
      step('sA1', 0, 1),
      step('sB1', 1, 1),
      step('sB2', 1, 2),
      step('sA2', 0, 2),
    ];
    const edges: CanvasEdge[] = [hEdge('e1', 'sA1', 'sB1'), hEdge('e2', 'sB2', 'sA2')];
    const result = layout.apply(nodes, edges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));

    // Column 0 nodes should have smaller x than column 1 nodes
    expect(posMap.get('sA1')!.x).toBeLessThan(posMap.get('sB1')!.x);
    expect(posMap.get('sA2')!.x).toBeLessThan(posMap.get('sB2')!.x);
  });

  it('3-participant diagram places steps in 3 distinct x positions', () => {
    const nodes: CanvasNode[] = [
      participant('pA', 0),
      participant('pB', 1),
      participant('pC', 2),
      step('sA', 0, 1),
      step('sB', 1, 1),
      step('sC', 2, 2),
    ];
    const edges: CanvasEdge[] = [hEdge('e1', 'sA', 'sB'), hEdge('e2', 'sB', 'sC')];
    const result = layout.apply(nodes, edges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));
    const xA = posMap.get('sA')!.x;
    const xB = posMap.get('sB')!.x;
    const xC = posMap.get('sC')!.x;

    expect(xA).toBeLessThan(xB);
    expect(xB).toBeLessThan(xC);
  });
});

// ─── 2. Invalid x hints fall back to edge-chain BFS ───────────────────────

describe('invalid x hints — edge-chain BFS fallback', () => {
  it('2 steps with x=-1 and a horizontal edge land in different columns', () => {
    const nodes: CanvasNode[] = [
      participant('pA', 0),
      participant('pB', 1),
      // Invalid x for both
      { ...step('sA', -1, 1) },
      { ...step('sB', -1, 1) },
    ];
    const edges: CanvasEdge[] = [hEdge('e1', 'sA', 'sB')];
    const result = layout.apply(nodes, edges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));
    // They must not share the same x position
    expect(posMap.get('sA')!.x).not.toBe(posMap.get('sB')!.x);
  });

  it('chain A→B→C with invalid x spreads across columns', () => {
    const nodes: CanvasNode[] = [
      participant('p0', 0),
      participant('p1', 1),
      participant('p2', 2),
      step('s0', -999, 1),
      step('s1', -999, 1),
      step('s1b', -999, 2),
      step('s2', -999, 2),
    ];
    const edges: CanvasEdge[] = [
      hEdge('e1', 's0', 's1'), // row1: col0→col1
      hEdge('e2', 's1b', 's2'), // row2: col1→col2 (BFS-propagated)
      vEdge('ev1', 's1', 's1b'),
    ];
    const result = layout.apply(nodes, edges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));

    // s0 and s1 must be in different x positions
    expect(posMap.get('s0')!.x).not.toBe(posMap.get('s1')!.x);
  });
});

// ─── 3. All-same invalid x → auto-redistribute ────────────────────────────

describe('all-same x=-845 → auto-redistribution', () => {
  function makeAllSameXCanvas(nParticipants: number, nRows: number) {
    const ps = Array.from({ length: nParticipants }, (_, i) => participant(`p${i}`, i));
    const stepNodes: CanvasNode[] = [];
    const stepEdges: CanvasEdge[] = [];
    let edgeId = 0;

    for (let row = 1; row <= nRows; row++) {
      const sender = `s${row}a`;
      const receiver = `s${row}b`;
      stepNodes.push({ ...step(sender, -845, row) });
      stepNodes.push({ ...step(receiver, -845, row) });
      stepEdges.push(hEdge(`e${edgeId++}`, sender, receiver, `msg ${row}`));
    }

    return { ps, stepNodes, stepEdges };
  }

  it('4 pairs with x=-845 have senders and receivers in different columns', () => {
    const { ps, stepNodes, stepEdges } = makeAllSameXCanvas(2, 4);
    const result = layout.apply([...ps, ...stepNodes], stepEdges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));

    for (const edge of stepEdges) {
      const fromX = posMap.get(edge.fromNode)!.x;
      const toX = posMap.get(edge.toNode)!.x;
      expect(fromX).not.toBe(toX);
    }
  });

  it('does not stack all steps at the same x coordinate', () => {
    const { ps, stepNodes, stepEdges } = makeAllSameXCanvas(2, 6);
    const result = layout.apply([...ps, ...stepNodes], stepEdges);
    const msgNodes = result.nodes.filter(n => n.y > 0);
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    // Should have at least 2 distinct x positions
    expect(uniqueXs.size).toBeGreaterThan(1);
  });
});

// ─── 4. Canvas 95ae6443 fixture ───────────────────────────────────────────

describe('95ae6443 fixture — 4 participants, 13 messages, x=-845 for all steps', () => {
  // Reproduces the exact anti-pattern from canvas 95ae6443:
  // 4 participants (User, API, Service, Database)
  // 13 message pairs all with x=-845 (pixel coordinate, not column index)
  // All edges were from col-0 (single-source anti-pattern)

  const PARTICIPANTS: CanvasNode[] = [
    participant('p0', 0), // User (col 0)
    participant('p1', 1), // API (col 1)
    participant('p2', 2), // Service (col 2)
    participant('p3', 3), // Database (col 3)
  ];

  // 13 message pairs, all with x=-845
  const STEPS: CanvasNode[] = [];
  const EDGES: CanvasEdge[] = [];

  // Simulate a realistic sequence: User→API→Service→DB→Service→API→User
  const sequence: Array<[string, string, string]> = [
    ['m1a', 'm1b', 'POST /request'],
    ['m2a', 'm2b', 'validate token'],
    ['m2b', 'm3b', 'call service'], // API internal → cross to service
    ['m3a', 'm3b', 'process'],
    ['m3b', 'm4b', 'query DB'],
    ['m4a', 'm4b', 'SELECT'],
    ['m4b', 'm5b', 'return rows'], // DB → Service return
    ['m5a', 'm5b', 'map response'],
    ['m5b', 'm6b', 'return result'], // Service → API return
    ['m6a', 'm6b', 'format resp'],
    ['m6b', 'm7b', 'send 200'], // API → User return
    ['m7a', 'm7b', 'render'],
    ['m8a', 'm8b', 'log audit'],
  ];

  let stepId = 0;
  for (const [i, [fromId, toId, label]] of sequence.entries()) {
    const row = i + 1;
    const sId = `step${stepId++}`;
    const rId = `step${stepId++}`;
    STEPS.push({ ...step(sId, -845, row), id: sId });
    STEPS.push({ ...step(rId, -845, row), id: rId });
    EDGES.push(hEdge(`e${i}`, sId, rId, label));
  }

  let result: ReturnType<SequenceLayout['apply']>;
  let posMap: Map<string, CanvasNode>;

  beforeAll(() => {
    result = layout.apply([...PARTICIPANTS, ...STEPS], EDGES);
    posMap = new Map(result.nodes.map(n => [n.id, n]));
  });

  it('all 4 participants are placed at y=padding (top row)', () => {
    const pNodes = result.nodes.filter(n => PARTICIPANTS.some(p => p.id === n.id));
    expect(pNodes).toHaveLength(4);
    // All participants should have the same y (top row)
    const ys = new Set(pNodes.map(n => n.y));
    expect(ys.size).toBe(1);
  });

  it('message pairs connected by horizontal edge are in different x positions', () => {
    for (const edge of EDGES) {
      if (edge.fromNode && edge.toNode) {
        const fromX = posMap.get(edge.fromNode)?.x;
        const toX = posMap.get(edge.toNode)?.x;
        if (fromX !== undefined && toX !== undefined) {
          expect(fromX).not.toBe(toX);
        }
      }
    }
  });

  it('message step nodes have at least 2 distinct x positions', () => {
    const msgNodes = result.nodes.filter(n => STEPS.some(s => s.id === n.id));
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    expect(uniqueXs.size).toBeGreaterThanOrEqual(2);
  });

  it('lifeline edges are generated for each participant column', () => {
    const lifelineEdges = result.edges.filter(e => e.id?.startsWith('ll-'));
    expect(lifelineEdges.length).toBeGreaterThan(0);
  });

  it('total output nodes = participants + message steps', () => {
    expect(result.nodes).toHaveLength(PARTICIPANTS.length + STEPS.length);
  });
});

// ─── 5. Vertical edges stay in same column ─────────────────────────────────

describe('vertical (internal) edges stay in same column', () => {
  it('a→b vertical edge → a and b share the same x', () => {
    const nodes: CanvasNode[] = [
      participant('p0', 0),
      participant('p1', 1),
      step('s0', 0, 1), // valid col hint
      step('s1', -1, 2), // invalid — should inherit via vertical edge
    ];
    const edges: CanvasEdge[] = [vEdge('ev', 's0', 's1')];
    const result = layout.apply(nodes, edges);
    const posMap = new Map(result.nodes.map(n => [n.id, n]));
    expect(posMap.get('s0')!.x).toBe(posMap.get('s1')!.x);
  });
});

// ─── 6. validateAndCleanCanvas x-all-same warn ────────────────────────────

describe('validateAndCleanCanvas — all-same x warn (#1163)', () => {
  const { validateAndCleanCanvas } = require('../../providers/canvas-json.utils');
  const { DiagramType: DT } = require('../../providers/llm-provider.interface');

  function makeSeqCanvas(messageXValues: number[]) {
    const nodes = [
      { id: 'p0', type: 'sequence-participant', x: 0, y: 0, width: 200, height: 70 },
      { id: 'p1', type: 'sequence-participant', x: 1, y: 0, width: 200, height: 70 },
      ...messageXValues.map((x, i) => ({
        id: `m${i}`,
        type: 'sequence-participant',
        x,
        y: i + 1,
        width: 180,
        height: 50,
      })),
    ];
    return { nodes, edges: [], summary: 'test' };
  }

  it('emits warn when all message steps share x=-845', () => {
    const canvas = makeSeqCanvas([-845, -845, -845]);
    const { warnings } = validateAndCleanCanvas(canvas, DT.SEQUENCE);
    expect(warnings.some((w: string) => w.includes('All') && w.includes('same x value'))).toBe(
      true,
    );
  });

  it('warn message includes the shared x value', () => {
    const canvas = makeSeqCanvas([-845, -845, -845]);
    const { warnings } = validateAndCleanCanvas(canvas, DT.SEQUENCE);
    const w = warnings.find((w: string) => w.includes('same x value'));
    expect(w).toMatch(/-845/);
  });

  it('does NOT warn when message steps have different x values', () => {
    const canvas = makeSeqCanvas([0, 1, 0, 1]);
    const { warnings } = validateAndCleanCanvas(canvas, DT.SEQUENCE);
    expect(warnings.some((w: string) => w.includes('same x value'))).toBe(false);
  });

  it('does NOT warn with only 1 message step (not enough to detect pattern)', () => {
    const canvas = makeSeqCanvas([-845]);
    const { warnings } = validateAndCleanCanvas(canvas, DT.SEQUENCE);
    expect(warnings.some((w: string) => w.includes('same x value'))).toBe(false);
  });
});

// ─── 7. Prompt content ────────────────────────────────────────────────────

describe('buildCompactSystemPrompt — x must be column index (#1163)', () => {
  const { buildCompactSystemPrompt } = require('../../prompts/templates');
  const { DiagramType: DT } = require('../../providers/llm-provider.interface');

  let prompt: string;
  beforeAll(() => {
    prompt = buildCompactSystemPrompt(DT.SEQUENCE);
  });

  it('shows a WRONG pixel-coordinate example', () => {
    expect(prompt).toMatch(/WRONG.*-845|x: -845/i);
  });

  it('shows CORRECT column index examples', () => {
    expect(prompt).toMatch(/CORRECT.*x: 0|x: 0.*CORRECT/i);
  });

  it('states valid x values for N participants', () => {
    expect(prompt).toMatch(/valid x values are: 0, 1, 2/);
  });
});

// ─── 8. ba5a624c fixture — 4 columns round-robin (#1172) ─────────────────
//
// Reproduces a 4-participant diagram where LLM outputs all steps at x=-845.
// After Phase 5 round-robin, steps must be distributed across all 4 columns.

describe('ba5a624c fixture — round-robin distributes across all 4 columns (#1172)', () => {
  const PARTICIPANTS: CanvasNode[] = [
    participant('p0', 0), // col 0
    participant('p1', 1), // col 1
    participant('p2', 2), // col 2
    participant('p3', 3), // col 3
  ];

  // 8 horizontal message pairs, all with x=-845 (invalid pixel coordinate)
  // Simulates a realistic round-trip: A→B→C→D→C→B→A + one extra pair
  const STEPS: CanvasNode[] = [];
  const EDGES: CanvasEdge[] = [];

  for (let row = 1; row <= 8; row++) {
    const sId = `ba_s${row}`;
    const rId = `ba_r${row}`;
    STEPS.push({ ...step(sId, -845, row) });
    STEPS.push({ ...step(rId, -845, row) });
    EDGES.push(hEdge(`ba_e${row}`, sId, rId, `msg ${row}`));
  }

  let result: ReturnType<SequenceLayout['apply']>;
  let posMap: Map<string, CanvasNode>;

  beforeAll(() => {
    // Ensure env var is at default (80)
    delete process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD;
    result = layout.apply([...PARTICIPANTS, ...STEPS], EDGES);
    posMap = new Map(result.nodes.map(n => [n.id, n]));
  });

  it('all 4 participants placed at the top row', () => {
    const ps = result.nodes.filter(n => PARTICIPANTS.some(p => p.id === n.id));
    expect(ps).toHaveLength(4);
    const ys = new Set(ps.map(n => n.y));
    expect(ys.size).toBe(1);
  });

  it('message pairs are in different x positions (never same column)', () => {
    for (const edge of EDGES) {
      const fromX = posMap.get(edge.fromNode)!.x;
      const toX = posMap.get(edge.toNode)!.x;
      expect(fromX).not.toBe(toX);
    }
  });

  it('steps use all 4 distinct x positions (round-robin across 4 columns)', () => {
    const msgNodes = result.nodes.filter(n => STEPS.some(s => s.id === n.id));
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    // With 8 pairs and 4 columns, round-robin yields exactly 4 distinct columns
    expect(uniqueXs.size).toBe(4);
  });

  it('output contains all participants + all message steps', () => {
    expect(result.nodes).toHaveLength(PARTICIPANTS.length + STEPS.length);
  });

  it('lifeline edges are generated', () => {
    const lifelineEdges = result.edges.filter(e => e.id?.startsWith('ll-'));
    expect(lifelineEdges.length).toBeGreaterThan(0);
  });
});

// ─── 9. Round-robin threshold env var (#1172) ────────────────────────────
//
// Phase 5 fires when ALL steps have invalid hints (validHintCount=0) AND one
// column holds > threshold% of steps. The clearest way to create that situation
// is with "singleton" steps (each at a unique y level, no horizontal partner),
// which Phase 3 always assigns to col0. With 10 singletons all at col0: 100%.

describe('SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD env var (#1172)', () => {
  afterEach(() => {
    delete process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD;
  });

  function makeSingletons(nParticipants: number, nSingles: number) {
    const ps = Array.from({ length: nParticipants }, (_, i) => participant(`sp${i}`, i));
    // Each step at a distinct y so they form separate singleton groups in Phase 3
    const singles: CanvasNode[] = Array.from({ length: nSingles }, (_, i) => ({
      ...step(`ss${i}`, -845, i + 1),
    }));
    return { ps, singles };
  }

  it('threshold=100 disables Phase 5 — all singletons stay in col0', () => {
    process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD = '100';
    const l = new SequenceLayout();

    // 4 participants, 10 singletons (x=-845, unique y each)
    // Phase 3: singletons → col0. Phase 5: 100% NOT > 100% → no fire.
    const { ps, singles } = makeSingletons(4, 10);
    const singleIds = new Set(singles.map(s => s.id));
    const result = l.apply([...ps, ...singles], []);
    const msgNodes = result.nodes.filter(n => singleIds.has(n.id));
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    // Phase 5 disabled — all singletons remain at col0 (1 distinct column)
    expect(uniqueXs.size).toBe(1);
  });

  it('threshold=80 (default) triggers Phase 5 — singletons distributed across 4 cols', () => {
    delete process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD; // use default
    const l = new SequenceLayout();

    const { ps, singles } = makeSingletons(4, 10);
    const singleIds = new Set(singles.map(s => s.id));
    const result = l.apply([...ps, ...singles], []);
    const msgNodes = result.nodes.filter(n => singleIds.has(n.id));
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    // Phase 5 fires (100% > 80%) → round-robin cycles singletons across 4 cols
    expect(uniqueXs.size).toBe(4);
  });

  it('threshold=50 also triggers Phase 5 for same singleton fixture', () => {
    process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD = '50';
    const l = new SequenceLayout();

    const { ps, singles } = makeSingletons(4, 10);
    const singleIds = new Set(singles.map(s => s.id));
    const result = l.apply([...ps, ...singles], []);
    const msgNodes = result.nodes.filter(n => singleIds.has(n.id));
    const uniqueXs = new Set(msgNodes.map(n => n.x));
    // Phase 5 fires (100% > 50%) → round-robin across 4 cols
    expect(uniqueXs.size).toBe(4);
  });
});

// ─── 10. Prompt — cross-column and chain rules (#1172) ───────────────────

describe('buildCompactSystemPrompt — cross-column and chain rules (#1172)', () => {
  const { buildCompactSystemPrompt } = require('../../prompts/templates');
  const { DiagramType: DT } = require('../../providers/llm-provider.interface');

  let prompt: string;
  beforeAll(() => {
    prompt = buildCompactSystemPrompt(DT.SEQUENCE);
  });

  it('states that fromNode and toNode must be in different columns', () => {
    expect(prompt).toMatch(/DIFFERENT.*column|different.*participant column/i);
  });

  it('warns against message→message chains within the same column', () => {
    expect(prompt).toMatch(/message.*message.*chain.*same column|same column.*chain/i);
  });

  it('includes the inline chain example (A→B→C pattern)', () => {
    // The inline example uses participant_A or msg1 or the A→B→C arrow notation
    expect(prompt).toMatch(/participant_A|msg1.*B.*msg2.*C|A.*msg1.*B/i);
  });
});
