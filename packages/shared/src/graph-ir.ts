/**
 * GraphIR — Graph Intermediate Representation
 *
 * 캔버스(React Flow JSON)와 Mermaid 다이어그램을 공통 그래프 표현으로 정규화하여
 * 구조적 비교(Jaccard similarity)를 가능하게 하는 중간 표현.
 *
 * @module @d-sket/shared/graph-ir
 */

// ─── Types ───────────────────────────────────────────────────────────

/** GraphIR 노드 — id만 필수, label은 선택 */
export interface GraphIRNode {
  id: string;
  label?: string;
  type?: string;
}

/** GraphIR 엣지 — source/target 필수, label 선택 */
export interface GraphIREdge {
  source: string;
  target: string;
  label?: string;
}

/** 정규화된 그래프 중간 표현 */
export interface GraphIR {
  nodes: GraphIRNode[];
  edges: GraphIREdge[];
}

/** Jaccard 비교 결과 — 3개 메트릭 */
export interface JaccardResult {
  /** 노드 ID 집합 Jaccard: |A∩B| / |A∪B| */
  node: number;
  /** 엣지(source→target 쌍) 집합 Jaccard */
  edge: number;
  /** 라벨 포함 엣지(source→target→label) 집합 Jaccard */
  labeledEdge: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────

function setJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 1 : intersection / union;
}

function edgeKey(e: GraphIREdge): string {
  return `${e.source}\0${e.target}`;
}

function labeledEdgeKey(e: GraphIREdge): string {
  return `${e.source}\0${e.target}\0${e.label ?? ''}`;
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * 두 GraphIR 간 Jaccard 유사도를 계산한다.
 *
 * - `node`: 노드 ID 집합 비교
 * - `edge`: (source, target) 쌍 비교
 * - `labeledEdge`: (source, target, label) 트리플 비교
 *
 * 각 값은 0~1이며, 1이면 완전 일치.
 */
export function jaccard(a: GraphIR, b: GraphIR): JaccardResult {
  const nodesA = new Set(a.nodes.map((n) => n.id));
  const nodesB = new Set(b.nodes.map((n) => n.id));

  const edgesA = new Set(a.edges.map(edgeKey));
  const edgesB = new Set(b.edges.map(edgeKey));

  const labeledA = new Set(a.edges.map(labeledEdgeKey));
  const labeledB = new Set(b.edges.map(labeledEdgeKey));

  return {
    node: setJaccard(nodesA, nodesB),
    edge: setJaccard(edgesA, edgesB),
    labeledEdge: setJaccard(labeledA, labeledB),
  };
}

export function computeIsolatedNodeRatio(graph: GraphIR): number {
  if (graph.nodes.length === 0) return 0;
  const connected = new Set<string>();
  for (const edge of graph.edges) {
    connected.add(edge.source);
    connected.add(edge.target);
  }
  const isolated = graph.nodes.filter((node) => !connected.has(node.id)).length;
  return isolated / graph.nodes.length;
}
