/**
 * canvas-json.utils unit tests (#1154)
 *
 * Regression tests for diagram-specific node types dropped in e7d1a739:
 *   - sequence-participant passes validateAndCleanCanvas (was wrongly dropped)
 *   - diagramRole → type promotion: type:"text" + diagramRole:"X" → type:"X"
 *   - roleSizes defaults: sequence-participant 160×60, flowchart-decision 160×100, etc.
 *   - All diagram-specific types recognised in validNodeTypes
 *   - Generic types (text, file, link, group, markdown) still accepted
 *   - Unknown types still rejected
 *
 * Also covers parseCanvasJson (markdown fence stripping) as a smoke test.
 */

import { validateAndCleanCanvas, parseCanvasJson } from '../canvas-json.utils';
import { DiagramType } from '../llm-provider.interface';
import { CanvasJsonResponse } from '../../prompts/templates';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeNode(
  overrides: Partial<{
    id: string;
    type: string;
    diagramRole: string;
    x: number;
    y: number;
    width: number;
    height: number;
    text: string;
  }> = {},
) {
  return {
    id: overrides.id ?? 'node-1',
    type: overrides.type ?? 'text',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    width: overrides.width ?? 0, // 0 → triggers default injection
    height: overrides.height ?? 0,
    ...(overrides.diagramRole && { diagramRole: overrides.diagramRole }),
    ...(overrides.text && { text: overrides.text }),
  };
}

function makeCanvas(
  nodes: ReturnType<typeof makeNode>[],
  edges: unknown[] = [],
): CanvasJsonResponse {
  return { nodes, edges, summary: 'test' } as unknown as CanvasJsonResponse;
}

// ─── Regression: #1154 — diagram-specific types ───────────────────────────────

describe('validateAndCleanCanvas — #1154 diagram-specific node types', () => {
  // ── sequence-participant ─────────────────────────────────────────────────────

  describe('sequence-participant', () => {
    it('passes validation when type is explicitly "sequence-participant"', () => {
      const canvas = makeCanvas([makeNode({ id: 'p1', type: 'sequence-participant' })]);
      const { canvas: out, warnings } = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
      expect(out.nodes).toHaveLength(1);
      expect(out.nodes[0].id).toBe('p1');
      expect(out.nodes[0].type).toBe('sequence-participant');
    });

    it('is promoted from type:"text" + diagramRole:"sequence-participant"', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'p1', type: 'text', diagramRole: 'sequence-participant' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
      expect(out.nodes).toHaveLength(1);
      expect(out.nodes[0].type).toBe('sequence-participant');
    });

    it('defaults to 160×60 when width/height are 0', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'p1', type: 'sequence-participant', width: 0, height: 0 }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(160);
      expect(out.nodes[0].height).toBe(60);
    });

    it('respects explicit width/height when provided', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'p1', type: 'sequence-participant', width: 200, height: 80 }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(200);
      expect(out.nodes[0].height).toBe(80);
    });
  });

  // ── mindmap types ────────────────────────────────────────────────────────────

  describe('mindmap node types', () => {
    it.each(['mindmap-root', 'mindmap-branch', 'mindmap-leaf'])('accepts type "%s"', type => {
      const canvas = makeCanvas([makeNode({ id: 'n1', type })]);
      const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.MINDMAP);
      expect(out.nodes).toHaveLength(1);
      expect(out.nodes[0].type).toBe(type);
    });

    it('promotes type:"text" + diagramRole:"mindmap-root" → "mindmap-root"', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'root', type: 'text', diagramRole: 'mindmap-root' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.MINDMAP);
      expect(out.nodes[0].type).toBe('mindmap-root');
    });

    it('mindmap-root defaults to 200×80', () => {
      const canvas = makeCanvas([makeNode({ id: 'r', type: 'text', diagramRole: 'mindmap-root' })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(200);
      expect(out.nodes[0].height).toBe(80);
    });

    it('mindmap-branch defaults to 160×60', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'b', type: 'text', diagramRole: 'mindmap-branch' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(160);
      expect(out.nodes[0].height).toBe(60);
    });
  });

  // ── flowchart types ──────────────────────────────────────────────────────────

  describe('flowchart node types', () => {
    it.each(['flowchart-start', 'flowchart-end', 'flowchart-process', 'flowchart-decision'])(
      'accepts type "%s"',
      type => {
        const canvas = makeCanvas([makeNode({ id: 'n1', type })]);
        const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.FLOWCHART);
        expect(out.nodes).toHaveLength(1);
      },
    );

    it('flowchart-start defaults to 120×48', () => {
      const canvas = makeCanvas([
        makeNode({ id: 's', type: 'text', diagramRole: 'flowchart-start' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(120);
      expect(out.nodes[0].height).toBe(48);
    });

    it('flowchart-decision defaults to 160×100', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'd', type: 'text', diagramRole: 'flowchart-decision' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(160);
      expect(out.nodes[0].height).toBe(100);
    });

    it('promotes type:"text" + diagramRole:"flowchart-decision" → "flowchart-decision"', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'dec', type: 'text', diagramRole: 'flowchart-decision' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.FLOWCHART);
      expect(out.nodes[0].type).toBe('flowchart-decision');
    });
  });

  // ── other diagram-specific types ─────────────────────────────────────────────

  describe('other diagram-specific types accepted', () => {
    it.each([
      ['erd-entity', DiagramType.ERD],
      ['org-profile', DiagramType.ORGCHART],
      ['timeline-event', DiagramType.TIMELINE],
      ['timeline-milestone', DiagramType.TIMELINE],
    ] as [string, DiagramType][])('accepts type "%s"', (type, dt) => {
      const canvas = makeCanvas([makeNode({ id: 'n1', type }), makeNode({ id: 'n2', type })]);
      const { canvas: out } = validateAndCleanCanvas(canvas, dt);
      expect(out.nodes.length).toBeGreaterThan(0);
      expect(out.nodes[0].type).toBe(type);
    });

    it('promotes diagramRole:"org-profile" from type:"text"', () => {
      const canvas = makeCanvas([
        makeNode({ id: 'ceo', type: 'text', diagramRole: 'org-profile' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas, DiagramType.ORGCHART);
      expect(out.nodes[0].type).toBe('org-profile');
    });
  });

  // ── generic types still work ─────────────────────────────────────────────────

  describe('generic node types still accepted', () => {
    it.each(['text', 'file', 'link', 'group', 'markdown'])('accepts "%s"', type => {
      const canvas = makeCanvas([makeNode({ id: 'n1', type })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes).toHaveLength(1);
    });
  });

  // ── unknown types still rejected ─────────────────────────────────────────────

  describe('unknown node types rejected', () => {
    it('drops a node with an unknown type', () => {
      const canvas = makeCanvas([makeNode({ id: 'bad', type: 'unknown-type' })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes).toHaveLength(0);
    });

    it('drops a node missing type entirely', () => {
      const canvas = makeCanvas([makeNode({ id: 'bad', type: '' })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes).toHaveLength(0);
    });
  });

  // ── diagramRole → type promotion does not fire for non-text types ────────────

  describe('ROLE_TO_TYPE promotion only fires when type is "text"', () => {
    it('does not change type when already set to a valid diagram type', () => {
      const canvas = makeCanvas([
        // type is already "mindmap-branch" — promotion should not change it
        makeNode({ id: 'b', type: 'mindmap-branch', diagramRole: 'mindmap-root' }),
      ]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].type).toBe('mindmap-branch');
    });
  });

  // ── generic fallback size when no roleSizes entry ────────────────────────────

  describe('generic 200×80 fallback for types without a roleSizes entry', () => {
    it('uses 200×80 for "erd-entity" (no custom role size)', () => {
      const canvas = makeCanvas([makeNode({ id: 'e', type: 'erd-entity' })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(200);
      expect(out.nodes[0].height).toBe(80);
    });

    it('uses 200×80 for plain "text" nodes', () => {
      const canvas = makeCanvas([makeNode({ id: 't', type: 'text' })]);
      const { canvas: out } = validateAndCleanCanvas(canvas);
      expect(out.nodes[0].width).toBe(200);
      expect(out.nodes[0].height).toBe(80);
    });
  });
});

// ─── parseCanvasJson smoke test ───────────────────────────────────────────────

describe('parseCanvasJson', () => {
  it('parses raw JSON', () => {
    const raw = JSON.stringify({ nodes: [{ id: 'n1', type: 'text' }], edges: [] });
    const result = parseCanvasJson(raw);
    expect(result).not.toBeNull();
    expect(result!.nodes).toHaveLength(1);
  });

  it('strips markdown code fences', () => {
    const raw = '```json\n{"nodes":[{"id":"n1"}],"edges":[]}\n```';
    const result = parseCanvasJson(raw);
    expect(result).not.toBeNull();
  });

  it('returns null for invalid JSON', () => {
    expect(parseCanvasJson('not json at all')).toBeNull();
  });
});

// ─── #1142-5: Snapshot tests for regression detection ────────────────────────

describe('validateAndCleanCanvas — snapshot regression (#1142-5)', () => {
  it('snapshot: mindmap with role promotion', () => {
    const canvas = makeCanvas(
      [
        makeNode({ id: 'root', type: 'text', diagramRole: 'mindmap-root' }),
        makeNode({ id: 'branch1', type: 'text', diagramRole: 'mindmap-branch' }),
        makeNode({ id: 'leaf1', type: 'text', diagramRole: 'mindmap-leaf' }),
      ],
      [
        { id: 'e1', fromNode: 'root', toNode: 'branch1', fromSide: 'right', toSide: 'left' },
        { id: 'e2', fromNode: 'branch1', toNode: 'leaf1', fromSide: 'right', toSide: 'left' },
      ],
    );
    expect(validateAndCleanCanvas(canvas, DiagramType.MINDMAP)).toMatchSnapshot();
  });

  it('snapshot: flowchart with dimensions', () => {
    const canvas = makeCanvas(
      [
        makeNode({ id: 'start', type: 'text', diagramRole: 'flowchart-start' }),
        makeNode({ id: 'process', type: 'text', diagramRole: 'flowchart-process' }),
        makeNode({ id: 'end', type: 'text', diagramRole: 'flowchart-end' }),
      ],
      [
        { id: 'e1', fromNode: 'start', toNode: 'process' },
        { id: 'e2', fromNode: 'process', toNode: 'end' },
      ],
    );
    expect(validateAndCleanCanvas(canvas, DiagramType.FLOWCHART)).toMatchSnapshot();
  });

  it('snapshot: edge cleanup (self-loop + missing ref)', () => {
    const canvas = makeCanvas(
      [makeNode({ id: 'n1' }), makeNode({ id: 'n2' })],
      [
        { id: 'e1', fromNode: 'n1', toNode: 'n2' },
        { id: 'e2', fromNode: 'n1', toNode: 'n1' }, // self-loop
        { id: 'e3', fromNode: 'n1', toNode: 'n999' }, // missing ref
      ],
    );
    expect(validateAndCleanCanvas(canvas)).toMatchSnapshot();
  });

  it('snapshot: parseCanvasJson full response', () => {
    const raw = JSON.stringify({
      nodes: [
        { id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 80, text: 'Hello' },
        { id: 'n2', type: 'text', x: 300, y: 0, width: 200, height: 80, text: 'World' },
      ],
      edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2', label: 'connects' }],
      summary: 'Snapshot test canvas',
    });
    expect(parseCanvasJson(raw)).toMatchSnapshot();
  });
});
