import { describe, it, expect } from 'vitest';
import { canvasToGraphIR } from '../canvas-to-graphir';
import { jaccard } from '../graph-ir';
import { mermaidToGraphIR } from '../mermaid-to-graphir';

describe('canvasToGraphIR', () => {
  it('converts React Flow format', () => {
    const canvas = {
      nodes: [
        { id: 'A', data: { label: 'Start', type: 'flowchart-start' } },
        { id: 'B', data: { label: 'End', type: 'flowchart-end' } },
      ],
      edges: [{ source: 'A', target: 'B', data: { label: 'go' } }],
    };

    const ir = canvasToGraphIR(canvas);
    expect(ir.nodes).toHaveLength(2);
    expect(ir.nodes[0]).toEqual({ id: 'A', label: 'Start', type: 'flowchart-start' });
    expect(ir.edges[0]).toEqual({ source: 'A', target: 'B', label: 'go' });
  });

  it('converts JSON Canvas (backend) format', () => {
    const canvas = {
      nodes: [
        { id: 'X', label: 'Node X', type: 'text' },
        { id: 'Y', text: 'Node Y', type: 'text' },
      ],
      edges: [{ fromNode: 'X', toNode: 'Y', label: 'link' }],
    };

    const ir = canvasToGraphIR(canvas);
    expect(ir.nodes).toHaveLength(2);
    expect(ir.nodes[0].label).toBe('Node X');
    expect(ir.nodes[1].label).toBe('Node Y');
    expect(ir.edges[0]).toEqual({ source: 'X', target: 'Y', label: 'link' });
  });

  it('edge.label string takes precedence over data.label', () => {
    const canvas = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ source: 'A', target: 'B', label: 'top', data: { label: 'nested' } }],
    };

    const ir = canvasToGraphIR(canvas);
    expect(ir.edges[0].label).toBe('top');
  });
});

describe('fixture integration: mermaid ↔ canvas jaccard', () => {
  it('flowchart-simple fixture → node jaccard = 1.0', () => {
    const mmd = `flowchart TD
    A[Start] --> B[Process]
    B --> C{Decision}
    C -->|Yes| D[End]
    C -->|No| B`;

    const canvas = {
      nodes: [
        { id: 'A', data: { label: 'Start' } },
        { id: 'B', data: { label: 'Process' } },
        { id: 'C', data: { label: 'Decision' } },
        { id: 'D', data: { label: 'End' } },
      ],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'C' },
        { source: 'C', target: 'D', data: { label: 'Yes' } },
        { source: 'C', target: 'B', data: { label: 'No' } },
      ],
    };

    const irMmd = mermaidToGraphIR(mmd);
    const irCanvas = canvasToGraphIR(canvas);
    const result = jaccard(irMmd, irCanvas);

    expect(result.node).toBe(1);
    expect(result.edge).toBe(1);
    expect(result.labeledEdge).toBe(1);
  });
});
