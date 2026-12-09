import { createWithEqualityFn } from 'zustand/traditional';
import { devtools } from 'zustand/middleware';
import { shallow } from 'zustand/shallow';

/**
 * Selection store — selectedNodeIds / selectedEdgeIds 의 단일 source of truth.
 *
 * canvasStore 에서 selectNodes / selectEdges / clearSelection / selectAll 을
 * 호출할 때 이 스토어를 통해 ID 목록을 업데이트한다.
 * React Flow nodes/edges 의 `selected` 필드 반영은 canvasStore 에서 담당한다.
 */

interface SelectionState {
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
}

interface SelectionActions {
  /** ID 목록만 갱신 (canvasStore 내부에서만 호출) */
  _setSelectedNodeIds: (ids: string[]) => void;
  _setSelectedEdgeIds: (ids: string[]) => void;
  /** 전체 초기화 */
  _clearAll: () => void;
}

const initialState: SelectionState = {
  selectedNodeIds: [],
  selectedEdgeIds: [],
};

export const useSelectionStore = createWithEqualityFn<SelectionState & SelectionActions>()(
  devtools(
    (set) => ({
      ...initialState,

      _setSelectedNodeIds: (ids) =>
        set({ selectedNodeIds: ids }, false, 'selection:setNodeIds'),

      _setSelectedEdgeIds: (ids) =>
        set({ selectedEdgeIds: ids }, false, 'selection:setEdgeIds'),

      _clearAll: () =>
        set({ selectedNodeIds: [], selectedEdgeIds: [] }, false, 'selection:clearAll'),
    }),
    { name: 'selection-store' }
  ),
  shallow
);

// ---------------------------------------------------------------------------
// Selector hooks
// ---------------------------------------------------------------------------

export const useSelectedNodeIds = () =>
  useSelectionStore((s) => s.selectedNodeIds);

export const useSelectedEdgeIds = () =>
  useSelectionStore((s) => s.selectedEdgeIds);

export const useSelectionState = () =>
  useSelectionStore(
    (s) => ({
      selectedNodeIds: s.selectedNodeIds,
      selectedEdgeIds: s.selectedEdgeIds,
    }),
    shallow
  );
