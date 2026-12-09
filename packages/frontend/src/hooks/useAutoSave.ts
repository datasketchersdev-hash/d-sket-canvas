import { useEffect, useRef, useCallback } from 'react';
import { useCanvasStore } from '@/store/canvasStore';
import { useHistoryStore } from '@/store/historyStore';
import { logger } from '@/lib/logger';

interface UseAutoSaveOptions {
  /** Debounce delay in milliseconds */
  delay?: number;
  /** Whether auto-save is enabled */
  enabled?: boolean;
  /** Callback to save the canvas */
  onSave: () => Promise<void>;
  /** Versioned persistence preserves in-flight edits and owns the saved indicator. */
  manageSavedState?: boolean;
  /** Called when save starts */
  onSaveStart?: () => void;
  /** Called when save completes */
  onSaveComplete?: () => void;
  /** Called when save fails */
  onSaveError?: (error: Error) => void;
}

/**
 * Hook for auto-saving canvas changes with debounce
 *
 * @example
 * ```tsx
 * useAutoSave({
 *   delay: 2000,
 *   enabled: true,
 *   onSave: async () => {
 *     await updateCanvas(canvasId, { nodes, edges });
 *   },
 * });
 * ```
 */
// BUG-AUTOSAVE-429: 429 에러 시 exponential backoff 딜레이 (ms)
const BACKOFF_DELAYS = [10_000, 30_000, 60_000] as const; // 10s, 30s, 60s
/** BUG-SAFARI-FREEZE: 연속 실패 상한 — 초과 시 자동 저장 중지 */
const MAX_FAILURE_COUNT = 10;

export function useAutoSave({
  delay = 2000,
  enabled = true,
  onSave,
  manageSavedState = false,
  onSaveStart,
  onSaveComplete,
  onSaveError,
}: UseAutoSaveOptions) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * BUG-SAFARI-FREEZE: 429 backoff 타이머를 timeoutRef와 분리하여 관리.
   * cleanup 시 두 타이머를 모두 명확히 정리해야 프리즈가 방지됨.
   */
  const backoffTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveGenerationRef = useRef(0);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const hasUnsavedChangesRef = useRef(false);
  /** BUG-AUTOSAVE-429: 연속 실패 횟수 (backoff 계산용, MAX_FAILURE_COUNT 상한 적용) */
  const failureCountRef = useRef(0);
  /**
   * BUG-SAFARI-FREEZE: 실패 횟수가 MAX_FAILURE_COUNT를 초과하면 자동 저장을 중지.
   * 사용자가 계속 편집하더라도 백그라운드에서 재귀 타이머가 쌓이는 것을 방지.
   */
  const autoSaveDisabledRef = useRef(false);
  /** #1083: true while in 429 backoff — scheduleSave records changes but skips timer */
  const isInBackoffRef = useRef(false);
  /** #837: Skip the first save trigger caused by initial data load */
  const isInitialLoadRef = useRef(true);

  // #842: Subscribe to individual selectors instead of destructuring the whole store.
  // This prevents performSave from being re-created on every unrelated store change.
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const canvasId = useCanvasStore((s) => s.canvasId);
  const isDirty = useCanvasStore((s) => s.isDirty);
  const setSaving = useCanvasStore((s) => s.setSaving);
  const setLastSavedAt = useCanvasStore((s) => s.setLastSavedAt);
  // Access historyStore outside React render cycle via getState() to avoid
  // adding it as a hook dependency (would cause performSave to re-create on
  // every version bump).
  const historyStoreRef = useRef(useHistoryStore);

  /**
   * Perform the actual save operation
   * BUG-AUTOSAVE-429: 429 응답 시 exponential backoff 적용 (즉시 재시도 차단)
   * BUG-SAFARI-FREEZE: performSave → setTimeout → performSave 재귀 제거.
   *   backoff 후 재시도는 scheduleSave를 호출하는 방식으로 변경.
   *   이렇게 하면 Safari 슬립 복귀 시 쌓인 타이머가 중복 실행되지 않는다.
   */
  const performSave = useCallback(async () => {
    const saveGeneration = saveGenerationRef.current;
    const isCurrentSave = () => (
      saveGenerationRef.current === saveGeneration && useCanvasStore.getState().canvasId === canvasId
    );
    if (!isCurrentSave()) return;
    // 자동 저장이 상한 초과로 비활성화된 경우 즉시 반환
    if (autoSaveDisabledRef.current) return;

    if (isSavingRef.current) {
      // Mark that we need to save again after current save completes
      pendingSaveRef.current = true;
      return;
    }

    isSavingRef.current = true;
    hasUnsavedChangesRef.current = false;
    setSaving(true);
    onSaveStart?.();

    let is429 = false;

    try {
      await onSave();
      if (!isCurrentSave()) return;
      failureCountRef.current = 0; // 성공 시 실패 카운터 초기화
      autoSaveDisabledRef.current = false; // 성공 시 비활성화 상태도 해제
      isInBackoffRef.current = false;
      if (!manageSavedState) setLastSavedAt(new Date().toISOString());

      // Sync historyStore so that lastSavedVersion reflects the server state.
      // This ensures canUndo/canRedo UI and "unsaved" indicators are accurate
      // after a successful auto-save (Bug #55).
      const { currentVersion, setLastSavedVersion } =
        historyStoreRef.current.getState();
      setLastSavedVersion(currentVersion);

      onSaveComplete?.();
    } catch (error) {
      if (!isCurrentSave()) return;
      logger.error('Auto-save failed:', error);
      hasUnsavedChangesRef.current = true;

      // BUG-AUTOSAVE-429: 429 감지 — backoff 적용, 즉시 재시도 차단
      const status = (error as { status?: number; statusCode?: number })?.status
        ?? (error as { status?: number; statusCode?: number })?.statusCode;
      if (status === 429) {
        is429 = true;
        failureCountRef.current += 1;

        // BUG-SAFARI-FREEZE: MAX_FAILURE_COUNT 초과 시 자동 저장 완전 중지
        if (failureCountRef.current > MAX_FAILURE_COUNT) {
          logger.error(
            `Auto-save disabled after ${MAX_FAILURE_COUNT} consecutive failures. ` +
            'Please reload the page or check your connection.'
          );
          autoSaveDisabledRef.current = true;
          // 기존 backoff 타이머도 정리
          if (backoffTimeoutRef.current) {
            clearTimeout(backoffTimeoutRef.current);
            backoffTimeoutRef.current = null;
          }
          onSaveError?.(error instanceof Error ? error : new Error('Auto-save stopped after too many failures'));
          // finally로 진행 후 종료
        } else {
          const backoffIndex = Math.min(failureCountRef.current - 1, BACKOFF_DELAYS.length - 1);
          const backoffDelay: number = (BACKOFF_DELAYS as readonly number[])[backoffIndex] ?? 60_000;
          logger.warn(`Auto-save 429: backoff ${backoffDelay / 1000}s (attempt ${failureCountRef.current})`);

          // #1083: Mark backoff active — scheduleSave will record changes but skip timer
          isInBackoffRef.current = true;
          pendingSaveRef.current = false;

          // BUG-SAFARI-FREEZE: 기존 backoff 타이머가 있으면 제거 후 새로 등록
          // (Safari 슬립 복귀 시 중복 타이머 누적 방지)
          if (backoffTimeoutRef.current) {
            clearTimeout(backoffTimeoutRef.current);
            backoffTimeoutRef.current = null;
          }

          // BUG-SAFARI-FREEZE: performSave 직접 재귀 호출 대신 scheduleSave를 통해
          // 단일 debounce 타이머로 수렴시킨다.
          backoffTimeoutRef.current = setTimeout(() => {
            backoffTimeoutRef.current = null;
            isInBackoffRef.current = false;
            if (hasUnsavedChangesRef.current && !autoSaveDisabledRef.current) {
              // scheduleSave가 내부에서 timeoutRef를 단일로 관리하므로 중복 없음
              hasUnsavedChangesRef.current = true;
              if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
              }
              timeoutRef.current = setTimeout(() => {
                timeoutRef.current = null;
                void performSave();
              }, 0);
            }
          }, backoffDelay);

          onSaveError?.(error instanceof Error ? error : new Error('Save failed'));
        }
      } else {
        failureCountRef.current = 0; // 429 외 에러는 카운터 초기화
        onSaveError?.(error instanceof Error ? error : new Error('Save failed'));
      }
    } finally {
      if (isCurrentSave()) {
        isSavingRef.current = false;
        setSaving(false);
        // 429가 아닌 경우에만 pendingSave 즉시 재시도
        if (!is429 && pendingSaveRef.current && !autoSaveDisabledRef.current) {
          pendingSaveRef.current = false;
          void performSave();
        }
      }
    }
  }, [canvasId, onSave, manageSavedState, onSaveStart, onSaveComplete, onSaveError, setSaving, setLastSavedAt]);

  /**
   * Schedule a debounced save
   */
  const scheduleSave = useCallback(() => {
    if (!enabled) return;
    // BUG-SAFARI-FREEZE: 자동 저장이 비활성화된 경우 신규 스케줄 거부
    if (autoSaveDisabledRef.current) return;

    // Mark that we have unsaved changes
    hasUnsavedChangesRef.current = true;

    // #1083: During 429 backoff, record changes but don't schedule a new timer.
    // The backoff timeout will pick up hasUnsavedChangesRef when it fires.
    if (isInBackoffRef.current) return;

    // Clear any existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Schedule new save
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      void performSave();
    }, delay);
  }, [enabled, delay, performSave]);

  /**
   * Trigger immediate save (bypasses debounce)
   */
  const saveNow = useCallback(async () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    await performSave();
  }, [performSave]);

  /**
   * Cancel any pending save
   */
  const cancelSave = useCallback(() => {
    saveGenerationRef.current += 1;
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    // BUG-SAFARI-FREEZE: backoff 타이머도 함께 취소
    if (backoffTimeoutRef.current) {
      clearTimeout(backoffTimeoutRef.current);
      backoffTimeoutRef.current = null;
    }
    pendingSaveRef.current = false;
    isSavingRef.current = false;
    isInBackoffRef.current = false;
    if (useCanvasStore.getState().canvasId === canvasId) setSaving(false);
  }, [canvasId, setSaving]);

  // A later response belongs to the editor that started the request.
  useEffect(() => () => {
    cancelSave();
    hasUnsavedChangesRef.current = false;
    failureCountRef.current = 0;
    autoSaveDisabledRef.current = false;
  }, [cancelSave]);

  // Watch for changes in nodes and edges to trigger auto-save
  // #837: Skip the very first effect (initial data load from server)
  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }
    if (enabled && nodes.length > 0 && isDirty) {
      scheduleSave();
    }
  }, [nodes, edges, isDirty, enabled, scheduleSave]);

  useEffect(() => {
    if (!enabled) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasUnsavedChanges =
        hasUnsavedChangesRef.current ||
        isSavingRef.current ||
        timeoutRef.current !== null;

      if (hasUnsavedChanges) {
        // Show browser's native "unsaved changes" dialog
        e.preventDefault();
        // eslint-disable-next-line deprecation/deprecation -- 일부 구버전 브라우저(특히 모바일 Safari)에서 dialog가 뜨려면 returnValue 필요
        e.returnValue = '';
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        hasUnsavedChangesRef.current &&
        !backoffTimeoutRef.current &&
        !autoSaveDisabledRef.current
      ) {
        void saveNow();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, saveNow]);

  return {
    /** Trigger immediate save */
    saveNow,
    /** Cancel pending save */
    cancelSave,
    /** Check if a save is currently in progress */
    isSaving: isSavingRef.current,
    /** Check if there are unsaved changes */
    hasUnsavedChanges: hasUnsavedChangesRef.current,
    /** True when auto-save has been disabled due to too many failures */
    isAutoSaveDisabled: autoSaveDisabledRef.current,
  };
}

export default useAutoSave;
