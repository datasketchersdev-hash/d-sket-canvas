import { useSelectionStore } from '../selectionStore';
import type { CanvasState, SliceSet } from './types';

export type CanvasElements = Pick<CanvasState, 'nodes' | 'edges'>;

export function removeCanvasElements(state: CanvasState, set: SliceSet, elements: CanvasElements) {
  const nodeIds = new Set(elements.nodes.map((node) => node.id));
  const edgeIds = new Set(elements.edges.map((edge) => edge.id));
  const nodes = state.nodes.filter((node) => !nodeIds.has(node.id));
  for (const edge of state.edges) {
    if (nodeIds.has(edge.source) || nodeIds.has(edge.target)) edgeIds.add(edge.id);
  }
  const edges = state.edges.filter((edge) => !edgeIds.has(edge.id));
  const selection = useSelectionStore.getState();
  const selectedNodeIds = selection.selectedNodeIds.filter((id) => !nodeIds.has(id));
  const selectedEdgeIds = selection.selectedEdgeIds.filter((id) => !edgeIds.has(id));
  selection._setSelectedNodeIds(selectedNodeIds);
  selection._setSelectedEdgeIds(selectedEdgeIds);
  set({ nodes, edges, selectedNodeIds, selectedEdgeIds, isDirty: true }, false, 'removeCanvasElements');
}

export function restoreCanvasElements(
  state: CanvasState,
  set: SliceSet,
  elements: CanvasElements,
): CanvasElements {
  const nodeIds = new Set(state.nodes.map((node) => node.id));
  const edgeIds = new Set(state.edges.map((edge) => edge.id));
  const nodes = elements.nodes.filter((node) => !nodeIds.has(node.id));
  for (const node of nodes) nodeIds.add(node.id);

  const restoredNodes = nodes.map((node) => ({
    ...node,
    // The original parent may have been deleted separately after this operation.
    parentId: node.parentId && nodeIds.has(node.parentId) ? node.parentId : undefined,
    selected: false,
  }));
  const restoredEdges = elements.edges
    .filter((edge) => !edgeIds.has(edge.id) && nodeIds.has(edge.source) && nodeIds.has(edge.target))
    .map((edge) => ({ ...edge, selected: false }));

  if (restoredNodes.length || restoredEdges.length) {
    set({
      nodes: [
        ...restoredNodes.filter((node) => node.type === 'group'),
        ...state.nodes,
        ...restoredNodes.filter((node) => node.type !== 'group'),
      ],
      edges: [...state.edges, ...restoredEdges],
      isDirty: true,
    }, false, 'restoreCanvasElements');
  }
  return { nodes: restoredNodes, edges: restoredEdges };
}
