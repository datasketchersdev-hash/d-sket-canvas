/**
 * AI Review Slice + clearGeneration fix — fix/aireview-modal-stuck
 *
 * 검증:
 * 1. clearGeneration() → isReviewMode 반드시 false로 리셋 (Reject All 버그 fix)
 * 2. clearGeneration() → generatedNodes / generatedEdges 비워짐
 * 3. clearGeneration() → acceptedNodeIds 비워짐
 * 4. enterReviewMode() → isReviewMode=true, acceptedNodeIds=전체 노드 IDs
 * 5. confirmAccepted() → 선택된 노드만 남음, isReviewMode=false
 * 6. toggleNodeAcceptance() → 해당 노드 on/off 토글
 * 7. acceptAllNodes() → 모든 노드 선택
 * 8. rejectAllNodes() → acceptedNodeIds 빈 Set
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { useAIStore } from '../index';
import type { CanvasNode } from '@/types';

function makeNode(id: string): CanvasNode {
  return { id, type: 'text', data: { type: 'text', text: `Node ${id}` }, position: { x: 0, y: 0 } } as unknown as CanvasNode;
}

describe('AI reviewSlice + clearGeneration fix', () => {
  beforeEach(() => {
    // Reset store to clean state
    useAIStore.setState({
      isGenerating: false,
      isReviewMode: false,
      generatedNodes: [],
      generatedEdges: [],
      acceptedNodeIds: new Set(),
      currentTaskId: null,
      progress: 0,
      currentStep: '',
      error: null,
      sseReconnectAttempts: 0,
      lastSeq: -1,
      isUpgradeRequired: false,
      placementOffset: undefined,
    } as Parameters<typeof useAIStore.setState>[0]);
  });

  it('1. clearGeneration → isReviewMode=false (Reject All 버그 fix)', () => {
    useAIStore.setState({ isReviewMode: true } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().clearGeneration();
    expect(useAIStore.getState().isReviewMode).toBe(false);
  });

  it('2. clearGeneration → generatedNodes/Edges 비워짐', () => {
    useAIStore.setState({
      generatedNodes: [makeNode('n1')],
      generatedEdges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().clearGeneration();
    expect(useAIStore.getState().generatedNodes).toHaveLength(0);
    expect(useAIStore.getState().generatedEdges).toHaveLength(0);
  });

  it('3. clearGeneration → acceptedNodeIds 빈 Set', () => {
    useAIStore.setState({ acceptedNodeIds: new Set(['n1', 'n2']) } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().clearGeneration();
    expect(useAIStore.getState().acceptedNodeIds.size).toBe(0);
  });

  it('4. enterReviewMode → isReviewMode=true, acceptedNodeIds=전체 노드', () => {
    useAIStore.setState({ generatedNodes: [makeNode('n1'), makeNode('n2')] } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().enterReviewMode();
    const state = useAIStore.getState();
    expect(state.isReviewMode).toBe(true);
    expect(state.acceptedNodeIds.has('n1')).toBe(true);
    expect(state.acceptedNodeIds.has('n2')).toBe(true);
  });

  it('5. confirmAccepted → 선택된 노드만 남음, isReviewMode=false', () => {
    useAIStore.setState({
      generatedNodes: [makeNode('n1'), makeNode('n2')],
      generatedEdges: [],
      isReviewMode: true,
      acceptedNodeIds: new Set(['n1']), // only n1 selected
    } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().confirmAccepted();
    const state = useAIStore.getState();
    expect(state.isReviewMode).toBe(false);
    expect(state.generatedNodes).toHaveLength(1);
    expect(state.generatedNodes[0]?.id).toBe('n1');
    expect(state.acceptedNodeIds.size).toBe(0);
  });

  it('6. toggleNodeAcceptance → on/off 토글', () => {
    useAIStore.setState({ acceptedNodeIds: new Set(['n1']) } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().toggleNodeAcceptance('n1');
    expect(useAIStore.getState().acceptedNodeIds.has('n1')).toBe(false);
    useAIStore.getState().toggleNodeAcceptance('n1');
    expect(useAIStore.getState().acceptedNodeIds.has('n1')).toBe(true);
  });

  it('7. acceptAllNodes → 모든 generatedNodes 선택', () => {
    useAIStore.setState({
      generatedNodes: [makeNode('a'), makeNode('b'), makeNode('c')],
      acceptedNodeIds: new Set(),
    } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().acceptAllNodes();
    const ids = useAIStore.getState().acceptedNodeIds;
    expect(ids.has('a')).toBe(true);
    expect(ids.has('b')).toBe(true);
    expect(ids.has('c')).toBe(true);
  });

  it('8. rejectAllNodes → acceptedNodeIds 빈 Set', () => {
    useAIStore.setState({ acceptedNodeIds: new Set(['x', 'y']) } as Parameters<typeof useAIStore.setState>[0]);
    useAIStore.getState().rejectAllNodes();
    expect(useAIStore.getState().acceptedNodeIds.size).toBe(0);
  });
});
