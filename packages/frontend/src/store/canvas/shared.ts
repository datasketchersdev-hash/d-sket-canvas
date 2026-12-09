/**
 * 슬라이스 간 공유 상태
 * #55: 원격 조작 시 히스토리 기록 건너뛰기 플래그
 */

import { useHistoryStore } from '../historyStore';
import { useAuthStore } from '../authStore';
import type { HistoryEntryInput } from '@/types/history';

let _skipHistory = false;

export function setSkipHistory(skip: boolean): void {
  _skipHistory = skip;
}

export function isSkipHistory(): boolean {
  return _skipHistory;
}

/**
 * #763: recordHistoryEntry — history push 보일러플레이트 제거 헬퍼.
 * crudSlice 각 액션에서 반복되던 historyStore + authStore 조회 + pushHistory 패턴을
 * 단일 함수로 추출. _skipHistory 플래그를 확인하므로 원격 조작 시 자동으로 건너뜁니다.
 */
export function recordHistoryEntry(
  entry: Omit<HistoryEntryInput, 'userId' | 'userName' | 'canvasVersion'>,
  immediate = false,
): string | undefined {
  if (_skipHistory) return;
  const historyStore = useHistoryStore.getState();
  const authStore = useAuthStore.getState();
  const canvasVersion = historyStore.incrementVersion();
  const input = {
    ...entry,
    userId: authStore.user?.id || 'anonymous',
    userName: authStore.user?.name || 'Anonymous',
    canvasVersion,
  };
  return immediate ? historyStore.pushHistory(input, true) : historyStore.pushHistory(input);
}
