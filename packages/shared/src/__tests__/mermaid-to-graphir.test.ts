import { describe, it, expect } from 'vitest';
import { mermaidToGraphIR } from '../mermaid-to-graphir';

describe('mermaidToGraphIR', () => {
  describe('flowchart', () => {
    it('parses simple flowchart with labeled edges', () => {
      const mmd = `flowchart TD
    A[Start] --> B[Process]
    B --> C{Decision}
    C -->|Yes| D[End]
    C -->|No| B`;

      const ir = mermaidToGraphIR(mmd);

      expect(ir.nodes.map((n) => n.id).sort()).toEqual(['A', 'B', 'C', 'D']);
      expect(ir.nodes.find((n) => n.id === 'A')?.label).toBe('Start');
      expect(ir.nodes.find((n) => n.id === 'C')?.label).toBe('Decision');

      expect(ir.edges).toHaveLength(4);
      expect(ir.edges).toContainEqual({ source: 'A', target: 'B', label: undefined });
      expect(ir.edges).toContainEqual({ source: 'B', target: 'C', label: undefined });
      expect(ir.edges).toContainEqual({ source: 'C', target: 'D', label: 'Yes' });
      expect(ir.edges).toContainEqual({ source: 'C', target: 'B', label: 'No' });
    });

    it('parses graph LR syntax', () => {
      const mmd = `graph LR
    A --> B
    B --> C`;

      const ir = mermaidToGraphIR(mmd);
      expect(ir.nodes).toHaveLength(3);
      expect(ir.edges).toHaveLength(2);
    });

    it('handles node-only declarations', () => {
      const mmd = `flowchart TD
    A[Hello]`;

      const ir = mermaidToGraphIR(mmd);
      expect(ir.nodes).toHaveLength(1);
      expect(ir.nodes[0]).toEqual({ id: 'A', label: 'Hello' });
      expect(ir.edges).toHaveLength(0);
    });
  });

  describe('sequenceDiagram', () => {
    it('parses participants and messages', () => {
      const mmd = `sequenceDiagram
    participant A as Alice
    participant B as Bob
    A->>B: Hello
    B-->>A: Hi back`;

      const ir = mermaidToGraphIR(mmd);

      expect(ir.nodes).toHaveLength(2);
      expect(ir.nodes.find((n) => n.id === 'A')?.label).toBe('Alice');
      expect(ir.edges).toHaveLength(2);
      expect(ir.edges[0]).toEqual({ source: 'A', target: 'B', label: 'Hello' });
      expect(ir.edges[1]).toEqual({ source: 'B', target: 'A', label: 'Hi back' });
    });

    it('auto-creates participants from messages', () => {
      const mmd = `sequenceDiagram
    X->>Y: test`;

      const ir = mermaidToGraphIR(mmd);
      expect(ir.nodes.map((n) => n.id).sort()).toEqual(['X', 'Y']);
    });
  });

  describe('erDiagram', () => {
    it('parses entity relationships', () => {
      const mmd = `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains`;

      const ir = mermaidToGraphIR(mmd);

      expect(ir.nodes.map((n) => n.id).sort()).toEqual([
        'CUSTOMER',
        'LINE_ITEM',
        'ORDER',
      ]);
      expect(ir.edges).toHaveLength(2);
      expect(ir.edges[0]).toEqual({
        source: 'CUSTOMER',
        target: 'ORDER',
        label: 'places',
      });
    });
  });

  describe('mindmap', () => {
    it('parses indented mindmap', () => {
      const mmd = `mindmap
  Root
    Branch1
      Leaf1
    Branch2`;

      const ir = mermaidToGraphIR(mmd);

      expect(ir.nodes).toHaveLength(4);
      // Root → Branch1, Root → Branch2, Branch1 → Leaf1
      expect(ir.edges).toHaveLength(3);
    });
  });

  describe('unknown', () => {
    it('returns empty GraphIR for unsupported types', () => {
      const ir = mermaidToGraphIR('classDiagram\n  ClassA <|-- ClassB');
      expect(ir.nodes).toEqual([]);
      expect(ir.edges).toEqual([]);
    });
  });
});
