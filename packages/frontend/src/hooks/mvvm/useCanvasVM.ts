import {
  useCanvasStore,
  useCanvasActions,
  useCanvasSelection,
  useCanvasViewportState,
  useCanvasHistory,
  useCanvasNodes,
  useCanvasEdges,
} from '@/store/canvasStore';

/**
 * useCanvasVM — canvasStore의 cross-component 상태/액션 wrapper
 * (Plan-10 Phase 3 / GitLab #1308 Phase-5).
 *
 * 컴포넌트(View)는 store를 직접 import하지 않고 본 훅으로 atomic state + actions에 접근.
 * 노드/엣지별 컴포넌트 VM(useTextNode/useMarkdownNode 등)이 이미 있는 영역과는 분리.
 *
 * Non-reactive snapshot이 필요한 곳(예: handler 안에서 현재 상태 읽기)은
 * `getCanvasState()` helper 사용 — useCanvasStore.getState() 직접 호출 회피.
 */
export function useCanvasVM() {
  const nodes = useCanvasNodes();
  const edges = useCanvasEdges();
  const selection = useCanvasSelection();
  const viewport = useCanvasViewportState();
  const history = useCanvasHistory();
  const actions = useCanvasActions();

  return {
    nodes,
    edges,
    selection,
    viewport,
    history,
    actions,
  };
}

/**
 * Non-reactive snapshot 조회 — handler 안에서 현재 state를 읽을 때 사용.
 * subscribe하지 않으므로 re-render 트리거 X.
 */
export function getCanvasState() {
  return useCanvasStore.getState();
}

export { useCanvasActions };
