/**
 * useTabKeyboard — 탭 키보드 내비게이션 공통 훅
 *
 * ARIA tablist 패턴의 키보드 내비게이션을 범용화합니다.
 * ArrowLeft/Right/Home/End 키 처리 + tabRefs 관리를 담당합니다.
 *
 * ## 사용 예시
 * ```tsx
 * const { tabRefs, handleKeyDown } = useTabKeyboard({
 *   tabs,
 *   activeTab,
 *   onTabChange: handleTabChange,
 * });
 *
 * tabs.map((tab, index) => (
 *   <button
 *     ref={(el) => { tabRefs.current[index] = el; }}
 *     onKeyDown={(e) => handleKeyDown(e, index)}
 *     tabIndex={activeTab === tab.id ? 0 : -1}
 *   />
 * ))
 * ```
 *
 * ## 키 동작
 * - ArrowRight: 다음 탭 (순환)
 * - ArrowLeft: 이전 탭 (순환)
 * - Home: 첫 번째 탭
 * - End: 마지막 탭
 */

import { useRef, useCallback } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
}

export interface UseTabKeyboardOptions<T extends string> {
  /** 탭 배열 — id 필드를 가진 객체 배열 */
  tabs: TabItem<T>[];
  /** 현재 활성 탭 ID */
  activeTab: T;
  /** 탭 변경 콜백 */
  onTabChange: (tabId: T) => void;
}

export interface UseTabKeyboardReturn {
  /** 각 탭 버튼 DOM ref 배열 — ref={(el) => { tabRefs.current[index] = el; }} 로 연결 */
  tabRefs: React.MutableRefObject<(HTMLButtonElement | null)[]>;
  /** onKeyDown 핸들러 — (e, index) 형태로 각 탭 버튼에 연결 */
  handleKeyDown: (e: React.KeyboardEvent, index: number) => void;
}

export function useTabKeyboard<T extends string>({
  tabs,
  onTabChange,
}: UseTabKeyboardOptions<T>): UseTabKeyboardReturn {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      const count = tabs.length;
      let nextIndex: number | null = null;

      if (e.key === 'ArrowRight') nextIndex = (index + 1) % count;
      else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
      else if (e.key === 'Home') nextIndex = 0;
      else if (e.key === 'End') nextIndex = count - 1;

      if (nextIndex !== null) {
        e.preventDefault();
        const nextTab = tabs[nextIndex];
        if (nextTab) {
          onTabChange(nextTab.id);
          tabRefs.current[nextIndex]?.focus();
        }
      }
    },
    [tabs, onTabChange],
  );

  return { tabRefs, handleKeyDown };
}
