/**
 * Mermaid → GraphIR 파서
 *
 * Mermaid 텍스트 다이어그램을 GraphIR로 변환한다.
 * 지원 다이어그램: flowchart/graph, sequenceDiagram, erDiagram, mindmap
 *
 * 전체 Mermaid 파서가 아니라 테스트 비교용 경량 파서.
 * 노드 ID / 엣지 관계만 추출하며, 스타일·subgraph 등은 무시한다.
 *
 * @module @d-sket/shared/mermaid-to-graphir
 */

import type { GraphIR, GraphIREdge, GraphIRNode } from './graph-ir';

// ─── Diagram type detection ──────────────────────────────────────────

type DiagramType = 'flowchart' | 'sequence' | 'er' | 'mindmap' | 'unknown';

function detectType(src: string): DiagramType {
  const first = src.trimStart();
  if (/^(flowchart|graph)\b/i.test(first)) return 'flowchart';
  if (/^sequenceDiagram/i.test(first)) return 'sequence';
  if (/^erDiagram/i.test(first)) return 'er';
  if (/^mindmap/i.test(first)) return 'mindmap';
  return 'unknown';
}

// ─── Flowchart / Graph ───────────────────────────────────────────────

/**
 * flowchart LR / graph TD 등 파싱.
 * 노드: A, A[Label], A(Label), A{Label}, A((Label)), A>Label]
 * 엣지: -->, ---, -.->, ===>, -->|label|, --|label|-->
 */
function parseFlowchart(src: string): GraphIR {
  const nodes = new Map<string, GraphIRNode>();
  const edges: GraphIREdge[] = [];

  const lines = src.split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    // skip directive, header, subgraph, end, style, class, click, empty
    if (
      !line ||
      /^(flowchart|graph)\b/i.test(line) ||
      /^(subgraph|end|style|classDef|class|click|linkStyle|%%)/i.test(line)
    ) {
      continue;
    }

    // Extract chains: A -->|yes| B --> C
    // Strategy: split on arrow patterns, collect nodes & edges
    const arrowRe =
      /\s*(---|-->|---->|-\.->|-.->|==>|===|~~>|--[^>|]*-->|--[^>|]*---|-\.\s*-\.->)\s*/;
    // More robust: find all edges in line
    const edgePattern =
      /([^\s-=.~|]+(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|\(\([^)]*\)\)|>[^\]]*\])?)\s*(?:--(?:>|-)(?:\|([^|]*)\|)?|==(?:>|=)(?:\|([^|]*)\|)?|-\.(?:->?)?(?:\|([^|]*)\|)?|~~>(?:\|([^|]*)\|)?|--\s*([^-|>]*?)\s*-->|--\s*([^-|>]*?)\s*---)\s*/g;

    // Simpler approach: extract node-edge-node patterns
    const simpleEdgeRe =
      /(\S+?)(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|\(\([^)]*\)\))?(?:\s*)(-->|---|-\.->|-.->|==>|~~>)(?:\|([^|]*)\|)?\s*(\S+?)(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|\(\([^)]*\)\))?(?:\s*$|\s+)/g;

    // Parse all edges on this line by iterating
    const tokenized = tokenizeFlowchartLine(line);
    if (tokenized) {
      for (const n of tokenized.nodes) {
        if (!nodes.has(n.id)) nodes.set(n.id, n);
      }
      edges.push(...tokenized.edges);
    }
  }

  return { nodes: [...nodes.values()], edges };
}

interface FlowchartLineParsed {
  nodes: GraphIRNode[];
  edges: GraphIREdge[];
}

function tokenizeFlowchartLine(line: string): FlowchartLineParsed | null {
  const nodes: GraphIRNode[] = [];
  const edges: GraphIREdge[] = [];

  // Node pattern: captures id and optional label in brackets/parens/braces
  const nodeRe =
    /([A-Za-z_][\w]*)(?:\[([^\]]*)\]|\(([^)]*)\)|\{([^}]*)\}|\(\(([^)]*)\)\)|>([^\]]*)\])?/;
  // Arrow pattern (between nodes)
  const arrowRe =
    /\s*(?:-->|---|-\.->|-.->|==>|~~>)(?:\|([^|]*)\|)?\s*|\s*--\s*([^-|>]*?)\s*-->\s*/;

  // Build combined regex to split alternating node/arrow
  const combined = new RegExp(
    `${nodeRe.source}(?:${arrowRe.source}${nodeRe.source})*`,
    'g',
  );

  // Fallback: manual chain parsing
  // Split on arrows, keeping arrows
  const parts = line.split(
    /(-->(?:\|[^|]*\|)?|---(?:\|[^|]*\|)?|-\.->(?:\|[^|]*\|)?|-.->(?:\|[^|]*\|)?|==>(?:\|[^|]*\|)?|~~>(?:\|[^|]*\|)?)/,
  );

  if (parts.length < 3) {
    // Single node declaration like "A[Label]"
    const m = line.match(
      /^([A-Za-z_][\w]*)(?:\["?([^\]"]*)"?\]|\("?([^)"]*)"?\)|\{"?([^}"]*)"?\}|\(\("?([^)"]*)"?\)\)|>"?([^\]"]*)"?\])?$/,
    );
    if (m) {
      const id = m[1];
      const label = m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6];
      nodes.push({ id, label });
      return { nodes, edges };
    }
    return null;
  }

  const chainNodes: GraphIRNode[] = [];
  const chainArrows: (string | undefined)[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;

    if (i % 2 === 0) {
      // Node part
      const m = part.match(
        /^([A-Za-z_][\w]*)(?:\["?([^\]"]*)"?\]|\("?([^)"]*)"?\)|\{"?([^}"]*)"?\}|\(\("?([^)"]*)"?\)\)|>"?([^\]"]*)"?\])?$/,
      );
      if (m) {
        const id = m[1];
        const label = m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6];
        const node: GraphIRNode = { id, label };
        chainNodes.push(node);
        if (!nodes.find((n) => n.id === id)) nodes.push(node);
      }
    } else {
      // Arrow part — extract label if |label| present
      const labelMatch = part.match(/\|([^|]*)\|/);
      chainArrows.push(labelMatch?.[1]);
    }
  }

  // Connect chain
  for (let i = 0; i < chainArrows.length; i++) {
    if (chainNodes[i] && chainNodes[i + 1]) {
      edges.push({
        source: chainNodes[i].id,
        target: chainNodes[i + 1].id,
        label: chainArrows[i],
      });
    }
  }

  return nodes.length > 0 ? { nodes, edges } : null;
}

// ─── Sequence Diagram ────────────────────────────────────────────────

function parseSequence(src: string): GraphIR {
  const nodes = new Map<string, GraphIRNode>();
  const edges: GraphIREdge[] = [];

  const lines = src.split('\n');
  for (const raw of lines) {
    const line = raw.trim();

    // participant / actor declarations
    const partMatch = line.match(
      /^(?:participant|actor)\s+(\S+?)(?:\s+as\s+(.+))?$/i,
    );
    if (partMatch) {
      const id = partMatch[1];
      nodes.set(id, { id, label: partMatch[2] ?? id });
      continue;
    }

    // Message arrows: A->>B: label, A-->>B: label, A-)B: label, etc.
    const msgMatch = line.match(
      /^(\S+?)\s*(->>|-->>|->|-->|-\)|--\)|-x|--x)\s*(\S+?)\s*:\s*(.*)$/i,
    );
    if (msgMatch) {
      const [, source, , target, label] = msgMatch;
      if (!nodes.has(source)) nodes.set(source, { id: source, label: source });
      if (!nodes.has(target)) nodes.set(target, { id: target, label: target });
      edges.push({ source, target, label: label.trim() || undefined });
    }
  }

  return { nodes: [...nodes.values()], edges };
}

// ─── ER Diagram ──────────────────────────────────────────────────────

function parseEr(src: string): GraphIR {
  const nodes = new Map<string, GraphIRNode>();
  const edges: GraphIREdge[] = [];

  const lines = src.split('\n');
  for (const raw of lines) {
    const line = raw.trim();

    // Relationship: CUSTOMER ||--o{ ORDER : places
    const relMatch = line.match(
      /^(\S+)\s+(\|[|o{}\s<>]+)\s*--\s*(\|?[|o{}\s<>]+)\s+(\S+)\s*:\s*(.+)$/,
    );
    if (relMatch) {
      const [, left, , , right, label] = relMatch;
      if (!nodes.has(left)) nodes.set(left, { id: left, label: left });
      if (!nodes.has(right)) nodes.set(right, { id: right, label: right });
      edges.push({ source: left, target: right, label: label.trim() });
      continue;
    }

    // Simpler ER relationship pattern
    const simpleRel = line.match(
      /^(\w+)\s+[|o{}]+--[|o{}]+\s+(\w+)\s*:\s*(.+)$/,
    );
    if (simpleRel) {
      const [, left, right, label] = simpleRel;
      if (!nodes.has(left)) nodes.set(left, { id: left, label: left });
      if (!nodes.has(right)) nodes.set(right, { id: right, label: right });
      edges.push({ source: left, target: right, label: label.trim() });
      continue;
    }

    // Entity block header: ENTITY {
    const entityMatch = line.match(/^(\w+)\s*\{/);
    if (entityMatch && !/^erDiagram$/i.test(entityMatch[1])) {
      const id = entityMatch[1];
      if (!nodes.has(id)) nodes.set(id, { id, label: id });
    }
  }

  return { nodes: [...nodes.values()], edges };
}

// ─── Mindmap ─────────────────────────────────────────────────────────

function parseMindmap(src: string): GraphIR {
  const nodes: GraphIRNode[] = [];
  const edges: GraphIREdge[] = [];
  const stack: { indent: number; id: string }[] = [];

  let counter = 0;
  const lines = src.split('\n');
  for (const raw of lines) {
    if (/^\s*mindmap\s*$/i.test(raw)) continue;
    if (!raw.trim()) continue;

    const indent = raw.search(/\S/);
    const text = raw.trim();
    if (!text) continue;

    const id = `mm_${counter++}`;
    nodes.push({ id, label: text });

    // Pop stack to find parent
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    if (stack.length > 0) {
      edges.push({ source: stack[stack.length - 1].id, target: id });
    }
    stack.push({ indent, id });
  }

  return { nodes, edges };
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Mermaid 텍스트를 GraphIR로 파싱한다.
 *
 * 지원 다이어그램: flowchart/graph, sequenceDiagram, erDiagram, mindmap
 * 미지원 타입은 빈 GraphIR을 반환.
 */
export function mermaidToGraphIR(mermaid: string): GraphIR {
  const type = detectType(mermaid);
  switch (type) {
    case 'flowchart':
      return parseFlowchart(mermaid);
    case 'sequence':
      return parseSequence(mermaid);
    case 'er':
      return parseEr(mermaid);
    case 'mindmap':
      return parseMindmap(mermaid);
    case 'unknown':
      return { nodes: [], edges: [] };
  }
}
