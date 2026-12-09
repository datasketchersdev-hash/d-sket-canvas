/**
 * historyPreviewStore — 버전 미리보기 도메인 (physical split #1)
 *
 * historyStore에서 가장 isolated한 슬라이스(previewVersion/isPreviewMode + 2개 액션)를
 * 분리. local(undo/redo) / sync(server fetch) 도메인과 독립적이라 안전하게 추출 가능.
 *
 * 호환성: historyStore.ts의 `usePreviewVersion` / `useIsPreviewMode` 셀렉터는
 * 본 store를 읽도록 facade로 유지. 기존 consumer는 영향 없음.
 *
 * EPIC #1315 C — physical split step 1.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

interface HistoryPreviewState {
  /** 현재 미리보기 중인 버전. null이면 preview 모드 아님 */
  previewVersion: number | null;
  /** preview 모드 활성화 여부 (previewVersion !== null과 동기) */
  isPreviewMode: boolean;
}

interface HistoryPreviewActions {
  /** 버전을 set하면 isPreviewMode=true. null이면 preview 종료 */
  setPreviewVersion: (version: number | null) => void;
  /** preview 모드 종료 (setPreviewVersion(null) 단축) */
  exitPreviewMode: () => void;
}

const initialState: HistoryPreviewState = {
  previewVersion: null,
  isPreviewMode: false,
};

export const useHistoryPreviewStore = create<HistoryPreviewState & HistoryPreviewActions>()(
  devtools(
    (set) => ({
      ...initialState,

      setPreviewVersion: (version: number | null) => {
        set(
          {
            previewVersion: version,
            isPreviewMode: version !== null,
          },
          false,
          'setPreviewVersion',
        );
      },

      exitPreviewMode: () => {
        set(initialState, false, 'exitPreviewMode');
      },
    }),
    { name: 'history-preview-store' },
  ),
);
