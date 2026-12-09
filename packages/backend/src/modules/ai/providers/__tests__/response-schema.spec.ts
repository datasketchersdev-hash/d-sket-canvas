/**
 * ResponseSchema Zod tests (#1173)
 *
 * Verifies Zod schema validates LLM responses correctly.
 */

import {
  canvasNodeSchema,
  canvasEdgeSchema,
  canvasResponseSchema,
  parseAndValidateCanvasResponse,
  validateSequenceSemantics,
} from '../response-schema';

describe('canvasNodeSchema', () => {
  it('accepts a valid node', () => {
    const result = canvasNodeSchema.safeParse({
      id: 'n1',
      type: 'text',
      x: 0,
      y: 0,
      width: 200,
      height: 80,
    });
    expect(result.success).toBe(true);
  });

  it('rejects node without id', () => {
    const result = canvasNodeSchema.safeParse({ type: 'text', x: 0, y: 0 });
    expect(result.success).toBe(false);
  });

  it('defaults x/y to 0 when missing', () => {
    const result = canvasNodeSchema.safeParse({ id: 'n1' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.x).toBe(0);
      expect(result.data.y).toBe(0);
    }
  });

  it('accepts mindmap-specific fields', () => {
    const result = canvasNodeSchema.safeParse({
      id: 'n1',
      type: 'mindmap-root',
      x: 0,
      y: 0,
      depth: 0,
      mindmapLevel: 'root',
    });
    expect(result.success).toBe(true);
  });

  it('passes through extra LLM fields', () => {
    const result = canvasNodeSchema.safeParse({
      id: 'n1',
      x: 0,
      y: 0,
      customField: 'keep me',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(result.data.customField).toBe('keep me');
    }
  });
});

describe('canvasEdgeSchema', () => {
  it('accepts a valid edge', () => {
    const result = canvasEdgeSchema.safeParse({
      id: 'e1',
      fromNode: 'n1',
      toNode: 'n2',
    });
    expect(result.success).toBe(true);
  });

  it('rejects edge without fromNode', () => {
    const result = canvasEdgeSchema.safeParse({ id: 'e1', toNode: 'n2' });
    expect(result.success).toBe(false);
  });

  it('accepts optional side/label/edgeType', () => {
    const result = canvasEdgeSchema.safeParse({
      id: 'e1',
      fromNode: 'n1',
      toNode: 'n2',
      fromSide: 'right',
      toSide: 'left',
      label: 'test',
      edgeType: 'smoothstep',
    });
    expect(result.success).toBe(true);
  });
});

describe('canvasResponseSchema', () => {
  it('accepts valid response', () => {
    const result = canvasResponseSchema.safeParse({
      nodes: [{ id: 'n1', x: 0, y: 0 }],
      edges: [],
      summary: 'Test',
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty nodes array', () => {
    const result = canvasResponseSchema.safeParse({
      nodes: [],
      edges: [],
    });
    expect(result.success).toBe(false);
  });

  it('defaults edges and summary when missing', () => {
    const result = canvasResponseSchema.safeParse({
      nodes: [{ id: 'n1' }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.edges).toEqual([]);
      expect(result.data.summary).toBe('Canvas generated successfully');
    }
  });
});

describe('parseAndValidateCanvasResponse', () => {
  it('parses valid JSON', () => {
    const result = parseAndValidateCanvasResponse(JSON.stringify({ nodes: [{ id: 'n1' }] }));
    expect(result.success).toBe(true);
  });

  it('strips markdown fences', () => {
    const result = parseAndValidateCanvasResponse('```json\n{"nodes":[{"id":"n1"}]}\n```');
    expect(result.success).toBe(true);
  });

  it('returns error for invalid JSON', () => {
    const result = parseAndValidateCanvasResponse('not json');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Invalid JSON');
    }
  });

  it('returns error for missing nodes', () => {
    const result = parseAndValidateCanvasResponse('{"edges":[]}');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Schema validation failed');
    }
  });

  it('passes through participantName/participantType fields (#1298)', () => {
    const result = parseAndValidateCanvasResponse(
      JSON.stringify({
        nodes: [
          {
            id: 'n1',
            type: 'text',
            x: 0,
            y: 0,
            text: 'User',
            participantName: 'User',
            participantType: 'actor',
            diagramRole: 'sequence-participant',
          },
          {
            id: 'n2',
            type: 'text',
            x: 1,
            y: 0,
            text: 'Server',
            participantName: 'Server',
            participantType: 'system',
            diagramRole: 'sequence-participant',
          },
        ],
        edges: [],
      }),
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data.nodes[0] as any).participantName).toBe('User');
      expect((result.data.nodes[0] as any).participantType).toBe('actor');
      expect((result.data.nodes[1] as any).participantName).toBe('Server');
      expect((result.data.nodes[1] as any).participantType).toBe('system');
    }
  });

  it('snapshot: parsed mindmap response', () => {
    const result = parseAndValidateCanvasResponse(
      JSON.stringify({
        nodes: [
          {
            id: 'root',
            type: 'mindmap-root',
            x: 0,
            y: 0,
            depth: 0,
            mindmapLevel: 'root',
            label: 'Topic',
          },
          {
            id: 'branch',
            type: 'mindmap-branch',
            x: 0,
            y: 0,
            depth: 1,
            mindmapLevel: 'branch',
            label: 'Sub',
          },
        ],
        edges: [{ id: 'e1', fromNode: 'root', toNode: 'branch' }],
        summary: 'Mindmap test',
      }),
    );
    expect(result).toMatchSnapshot();
  });
});

describe('validateSequenceSemantics (#1298)', () => {
  const makeResponse = (nodes: any[]) => ({
    nodes,
    edges: [],
    summary: 'test',
  });

  it('valid: participants with participantName', () => {
    const result = validateSequenceSemantics(
      makeResponse([
        {
          id: 'n1',
          x: 0,
          y: 0,
          text: 'User',
          diagramRole: 'sequence-participant',
          participantName: 'User',
          participantType: 'actor',
        },
        {
          id: 'n2',
          x: 1,
          y: 0,
          text: 'Server',
          diagramRole: 'sequence-participant',
          participantName: 'Server',
          participantType: 'system',
        },
      ]),
    );
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('invalid: participant missing participantName', () => {
    const result = validateSequenceSemantics(
      makeResponse([
        {
          id: 'n1',
          x: 0,
          y: 0,
          text: 'User',
          diagramRole: 'sequence-participant',
          participantName: 'User',
        },
        { id: 'n2', x: 1, y: 0, text: 'Server', diagramRole: 'sequence-participant' },
      ]),
    );
    expect(result.valid).toBe(false);
    expect(result.issues.some((i: string) => i.includes('participantName'))).toBe(true);
  });

  it('invalid: participant with invalid participantType', () => {
    const result = validateSequenceSemantics(
      makeResponse([
        {
          id: 'n1',
          x: 0,
          y: 0,
          text: 'User',
          diagramRole: 'sequence-participant',
          participantName: 'User',
          participantType: 'invalid',
        },
        {
          id: 'n2',
          x: 1,
          y: 0,
          text: 'Server',
          diagramRole: 'sequence-participant',
          participantName: 'Server',
          participantType: 'system',
        },
      ]),
    );
    expect(result.valid).toBe(false);
    expect(result.issues.some((i: string) => i.includes('participantType'))).toBe(true);
  });

  it('valid: participantType is optional (no error if omitted)', () => {
    const result = validateSequenceSemantics(
      makeResponse([
        {
          id: 'n1',
          x: 0,
          y: 0,
          text: 'User',
          diagramRole: 'sequence-participant',
          participantName: 'User',
        },
        {
          id: 'n2',
          x: 1,
          y: 0,
          text: 'Server',
          diagramRole: 'sequence-participant',
          participantName: 'Server',
        },
      ]),
    );
    // Only participantName is strictly required; participantType is validated if present
    expect(result.valid).toBe(true);
  });
});
