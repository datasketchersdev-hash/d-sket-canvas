/**
 * Canvas JSON → GraphIR 정규화
 *
 * 프론트엔드 React Flow 형식과 백엔드 JSON Canvas 형식 모두 지원.
 * 노드 id/label, 엣지 source→target/label만 추출하여 GraphIR로 변환.
 *
 * @module @d-sket/shared/canvas-to-graphir
 */

import type { GraphIR, GraphIREdge, GraphIRNode } from './graph-ir';

// ─── Input types (loose — 외부 JSON 수용) ────────────────────────────

/** React Flow 노드 형식 (프론트엔드) */
interface ReactFlowNode {
  id: string;
  data?: { label?: string; text?: string; type?: string };
  type?: string;
}

/** React Flow 엣지 형식 (프론트엔드) */
interface ReactFlowEdge {
  source: string;
  target: string;
  data?: { label?: string };
  label?: string;
}

/** JSON Canvas 노드 형식 (백엔드) */
interface JsonCanvasNode {
  id: string;
  label?: string;
  text?: string;
  type?: string;
}

/** JSON Canvas 엣지 형식 (백엔드) */
interface JsonCanvasEdge {
  fromNode: string;
  toNode: string;
  label?: string;
}

/** 통합 캔버스 입력 — React Flow 또는 JSON Canvas 형식 */
export interface CanvasInput {
  nodes: (ReactFlowNode | JsonCanvasNode)[];
  edges: (ReactFlowEdge | JsonCanvasEdge)[];
}

// ─── Helpers ─────────────────────────────────────────────────────────

function isReactFlowEdge(
  e: ReactFlowEdge | JsonCanvasEdge,
): e is ReactFlowEdge {
  return 'source' in e && 'target' in e;
}

function extractNodeLabel(n: ReactFlowNode | JsonCanvasNode): string | undefined {
  // React Flow: data.label or data.text
  if ('data' in n && n.data) {
    return n.data.label ?? n.data.text;
  }
  // JSON Canvas: label or text at top level
  const jc = n as JsonCanvasNode;
  return jc.label ?? jc.text;
}

function extractNodeType(n: ReactFlowNode | JsonCanvasNode): string | undefined {
  if ('data' in n && n.data?.type) return n.data.type;
  return n.type;
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * 캔버스 JSON (React Flow 또는 JSON Canvas)을 GraphIR로 변환한다.
 */
export function canvasToGraphIR(canvas: CanvasInput): GraphIR {
  const nodes: GraphIRNode[] = canvas.nodes.map((n) => ({
    id: n.id,
    label: extractNodeLabel(n),
    type: extractNodeType(n),
  }));

  const edges: GraphIREdge[] = canvas.edges.map((e) => {
    if (isReactFlowEdge(e)) {
      const label =
        typeof e.label === 'string'
          ? e.label
          : e.data?.label;
      return { source: e.source, target: e.target, label };
    }
    return { source: e.fromNode, target: e.toNode, label: e.label };
  });

  return { nodes, edges };
}
