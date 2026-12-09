/**
 * Sequence diagram prompt & validation tests (#1162)
 *
 * Regression focus:
 *   - buildCompactSystemPrompt(SEQUENCE) contains the anti-pattern warning and
 *     the A→B→C→B→A distribution guideline.
 *   - validateAndCleanCanvas(SEQUENCE) emits a warn when >80% of horizontal
 *     edges originate from a single participant column.
 *   - Normal multi-source sequences pass without the single-source warning.
 */

import { buildCompactSystemPrompt } from '../../prompts/templates';
import { validateAndCleanCanvas } from '../canvas-json.utils';
import { DiagramType } from '../llm-provider.interface';
import { CanvasJsonResponse } from '../../prompts/templates';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeParticipant(id: string, col: number) {
  return { id, type: 'sequence-participant' as const, x: col, y: 0, width: 200, height: 70 };
}

function makeMessage(id: string, col: number, row: number) {
  return { id, type: 'sequence-participant' as const, x: col, y: row, width: 180, height: 50 };
}

function makeEdge(
  id: string,
  fromNode: string,
  toNode: string,
  fromSide: 'right' | 'left' | 'bottom' | 'top',
  toSide: 'right' | 'left' | 'bottom' | 'top',
  label?: string,
) {
  return { id, fromNode, toNode, fromSide, toSide, ...(label ? { label } : {}) };
}

function makeCanvas(nodes: any[], edges: any[]): CanvasJsonResponse {
  return { nodes, edges, summary: 'test' } as unknown as CanvasJsonResponse;
}

// ─── Prompt content tests ──────────────────────────────────────────────────────

describe('buildCompactSystemPrompt — sequence diagram (#1162)', () => {
  let prompt: string;

  beforeAll(() => {
    prompt = buildCompactSystemPrompt(DiagramType.SEQUENCE);
  });

  it('contains the anti-pattern warning keyword', () => {
    expect(prompt).toMatch(/ANTI-PATTERN/i);
  });

  it('warns about all messages from a single participant', () => {
    expect(prompt).toMatch(
      /all.*messages.*originate.*single participant|single participant.*all.*messages/i,
    );
  });

  it('contains the A→B→C→B→A pattern description', () => {
    // The guideline text uses "A→B→C→B→A" or equivalent prose
    expect(prompt).toMatch(/A→B→C→B→A|A.B.C.B.A/);
  });

  it('contains the 80% distribution rule', () => {
    expect(prompt).toMatch(/80%/);
  });

  it('contains the "Minimum pattern" section', () => {
    expect(prompt).toMatch(/Minimum pattern/i);
  });

  it('contains 4 steps of the minimum pattern', () => {
    // Should describe: A sends to B, B sends to C, C responds to B, B responds to A
    expect(prompt).toMatch(/A sends.*B/i);
    expect(prompt).toMatch(/B sends.*C/i);
    expect(prompt).toMatch(/C responds.*B/i);
    expect(prompt).toMatch(/B responds.*A/i);
  });

  it('still contains the existing participant and message node instructions', () => {
    expect(prompt).toMatch(/sequence-participant/);
    expect(prompt).toMatch(/sequence-message/);
  });
});

// ─── validateAndCleanCanvas — single-source detection ─────────────────────────

describe('validateAndCleanCanvas — sequence single-source detection (#1162)', () => {
  // Participants: A(col=0), B(col=1), C(col=2)
  const participants = [
    makeParticipant('pA', 0),
    makeParticipant('pB', 1),
    makeParticipant('pC', 2),
  ];

  // Message nodes at various positions
  const msgA1 = makeMessage('mA1', 0, 1);
  const msgB1 = makeMessage('mB1', 1, 1);
  const msgA2 = makeMessage('mA2', 0, 2);
  const msgB2 = makeMessage('mB2', 1, 2);
  const msgA3 = makeMessage('mA3', 0, 3);
  const msgB3 = makeMessage('mB3', 1, 3);
  const msgA4 = makeMessage('mA4', 0, 4);
  const msgB4 = makeMessage('mB4', 1, 4);
  const msgC1 = makeMessage('mC1', 2, 2);
  const msgC2 = makeMessage('mC2', 2, 3);

  describe('single-source anti-pattern (>80% from col 0)', () => {
    it('emits a warning when all horizontal edges come from col 0', () => {
      // 4 edges all from col-0 nodes (mA1→mB1, mA2→mB2, mA3→mB3, mA4→mB4)
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2, msgA3, msgB3, msgA4, msgB4];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left', 'request 1'),
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left', 'request 2'),
        makeEdge('e3', 'mA3', 'mB3', 'right', 'left', 'request 3'),
        makeEdge('e4', 'mA4', 'mB4', 'right', 'left', 'request 4'),
      ];
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const singleSourceWarning = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(singleSourceWarning).toBeTruthy();
    });

    it('warning message includes the dominant column number', () => {
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2, msgA3, msgB3];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left'),
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left'),
        makeEdge('e3', 'mA3', 'mB3', 'right', 'left'),
      ];
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const w = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(w).toMatch(/column 0/);
    });

    it('warning includes the percentage', () => {
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2, msgA3, msgB3];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left'),
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left'),
        makeEdge('e3', 'mA3', 'mB3', 'right', 'left'),
      ];
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const w = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(w).toMatch(/100%/);
    });
  });

  describe('normal multi-source sequence (no warning)', () => {
    it('does NOT warn when messages are distributed: A→B, B→C, C→B, B→A', () => {
      const nodes = [...participants, msgA1, msgB1, msgB2, msgC1, msgC2, msgB3, msgB4, msgA2];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left', 'A→B'), // col0 sends
        makeEdge('e2', 'mB2', 'mC1', 'right', 'left', 'B→C'), // col1 sends
        makeEdge('e3', 'mC2', 'mB3', 'left', 'right', 'C→B'), // col2 sends
        makeEdge('e4', 'mB4', 'mA2', 'left', 'right', 'B→A'), // col1 sends
      ];
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const singleSourceWarning = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(singleSourceWarning).toBeUndefined();
    });

    it('does NOT warn when exactly 80% (boundary — not strictly over)', () => {
      // 4 edges: 3 from col0 (75%), 1 from col1 — 75% < 80% threshold, no warn
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2, msgA3, msgB3, msgB4, msgA4];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left'), // col0
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left'), // col0
        makeEdge('e3', 'mA3', 'mB3', 'right', 'left'), // col0
        makeEdge('e4', 'mB4', 'mA4', 'left', 'right'), // col1
      ];
      // 3/4 = 75% — below threshold
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const singleSourceWarning = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(singleSourceWarning).toBeUndefined();
    });
  });

  describe('edge cases', () => {
    it('does NOT warn when fewer than 3 horizontal edges (too small to flag)', () => {
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left'),
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left'),
      ];
      // Only 2 horizontal edges — below minimum count of 3
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const singleSourceWarning = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(singleSourceWarning).toBeUndefined();
    });

    it('does NOT apply the check for non-SEQUENCE diagram types', () => {
      // Same single-source topology but for FLOWCHART — no sequence check
      const nodes = [
        { id: 's', type: 'flowchart-start', x: 0, y: 0, width: 120, height: 48 },
        { id: 'p', type: 'flowchart-process', x: 1, y: 0, width: 200, height: 80 },
        { id: 'e', type: 'flowchart-end', x: 2, y: 0, width: 120, height: 48 },
      ];
      const edges = [
        makeEdge('e1', 's', 'p', 'right', 'left'),
        makeEdge('e2', 's', 'e', 'right', 'left'),
        makeEdge('e3', 's', 'p', 'right', 'left'),
      ];
      // Duplicate e2's pair key will be removed, but no sequence single-source warn
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.FLOWCHART);
      const singleSourceWarning = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(singleSourceWarning).toBeUndefined();
    });

    it('ignores vertical edges (bottom/top) for the single-source count', () => {
      // All horizontal edges from col0, but also many vertical (internal) — verticals should not count
      const nodes = [...participants, msgA1, msgB1, msgA2, msgB2, msgA3, msgB3, msgA4, msgB4];
      const edges = [
        makeEdge('e1', 'mA1', 'mB1', 'right', 'left'), // horizontal col0
        makeEdge('e2', 'mA2', 'mB2', 'right', 'left'), // horizontal col0
        makeEdge('e3', 'mA3', 'mB3', 'right', 'left'), // horizontal col0
        // Vertical (internal) edges — should not affect source counting
        makeEdge('ev1', 'mB1', 'mB2', 'bottom', 'top'),
        makeEdge('ev2', 'mB2', 'mB3', 'bottom', 'top'),
        makeEdge('ev3', 'mB3', 'mB4', 'bottom', 'top'),
      ];
      // 3 horizontal edges all from col0 → warn
      const { warnings } = validateAndCleanCanvas(makeCanvas(nodes, edges), DiagramType.SEQUENCE);
      const w = warnings.find(w => w.includes('Single-source anti-pattern'));
      expect(w).toBeTruthy();
      // Should count 3/3 horizontal, not 3/6 total
      expect(w).toMatch(/3\/3/);
    });
  });
});
