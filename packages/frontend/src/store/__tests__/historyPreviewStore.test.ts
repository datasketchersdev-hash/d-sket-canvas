/**
 * historyPreviewStore Tests — EPIC #1315 C physical split step 1
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useHistoryPreviewStore } from '../historyPreviewStore';

describe('historyPreviewStore', () => {
  beforeEach(() => {
    useHistoryPreviewStore.getState().exitPreviewMode();
  });

  it('초기 상태: previewVersion=null, isPreviewMode=false', () => {
    const s = useHistoryPreviewStore.getState();
    expect(s.previewVersion).toBeNull();
    expect(s.isPreviewMode).toBe(false);
  });

  it('setPreviewVersion(n) → previewVersion=n, isPreviewMode=true', () => {
    useHistoryPreviewStore.getState().setPreviewVersion(7);
    const s = useHistoryPreviewStore.getState();
    expect(s.previewVersion).toBe(7);
    expect(s.isPreviewMode).toBe(true);
  });

  it('setPreviewVersion(null) → preview 모드 해제', () => {
    useHistoryPreviewStore.getState().setPreviewVersion(7);
    useHistoryPreviewStore.getState().setPreviewVersion(null);
    const s = useHistoryPreviewStore.getState();
    expect(s.previewVersion).toBeNull();
    expect(s.isPreviewMode).toBe(false);
  });

  it('exitPreviewMode() → 항상 초기 상태로 리셋', () => {
    useHistoryPreviewStore.getState().setPreviewVersion(99);
    useHistoryPreviewStore.getState().exitPreviewMode();
    const s = useHistoryPreviewStore.getState();
    expect(s.previewVersion).toBeNull();
    expect(s.isPreviewMode).toBe(false);
  });
});
