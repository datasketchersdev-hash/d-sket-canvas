/**
 * historyStore domain bundle hook Tests — EPIC #1312 C-2 step 2
 *
 * 검증: 각 bundle hook이 도메인에 맞는 state + actions를 노출
 */

import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useHistoryLocal,
  useHistorySync,
  useHistoryPreview,
} from '../historyStore';
// #1315 C: preview slice는 별도 physical store로 이동
import { useHistoryPreviewStore } from '../historyPreviewStore';

describe('useHistoryLocal bundle', () => {
  it('local 도메인 state + actions 노출', () => {
    const { result } = renderHook(() => useHistoryLocal());
    expect(result.current.undoStack).toBeDefined();
    expect(result.current.redoStack).toBeDefined();
    expect(typeof result.current.pushHistory).toBe('function');
    expect(typeof result.current.undo).toBe('function');
    expect(typeof result.current.redo).toBe('function');
    expect(typeof result.current.canUndo).toBe('function');
    expect(typeof result.current.canRedo).toBe('function');
    expect(typeof result.current.clearHistory).toBe('function');
    expect(typeof result.current.incrementVersion).toBe('function');
  });

  it('sync/preview 도메인 누출 없음', () => {
    const { result } = renderHook(() => useHistoryLocal());
    expect((result.current as Record<string, unknown>).serverHistory).toBeUndefined();
    expect((result.current as Record<string, unknown>).previewVersion).toBeUndefined();
    expect((result.current as Record<string, unknown>).fetchHistory).toBeUndefined();
  });
});

describe('useHistorySync bundle', () => {
  it('sync 도메인 state + actions 노출', () => {
    const { result } = renderHook(() => useHistorySync());
    expect(result.current.serverHistory).toBeDefined();
    expect(typeof result.current.isLoadingHistory).toBe('boolean');
    expect(typeof result.current.fetchHistory).toBe('function');
    expect(typeof result.current.fetchMoreHistory).toBe('function');
    expect(typeof result.current.restoreToVersion).toBe('function');
    expect(typeof result.current.clearHistoryLoadError).toBe('function');
  });

  it('local/preview 도메인 누출 없음', () => {
    const { result } = renderHook(() => useHistorySync());
    expect((result.current as Record<string, unknown>).undoStack).toBeUndefined();
    expect((result.current as Record<string, unknown>).previewVersion).toBeUndefined();
  });
});

describe('useHistoryPreview bundle', () => {
  it('preview 도메인 state + actions 노출', () => {
    const { result } = renderHook(() => useHistoryPreview());
    expect(result.current.previewVersion).toBeDefined(); // null 또는 number
    expect(typeof result.current.isPreviewMode).toBe('boolean');
    expect(typeof result.current.setPreviewVersion).toBe('function');
    expect(typeof result.current.exitPreviewMode).toBe('function');
  });

  it('local/sync 도메인 누출 없음', () => {
    const { result } = renderHook(() => useHistoryPreview());
    expect((result.current as Record<string, unknown>).undoStack).toBeUndefined();
    expect((result.current as Record<string, unknown>).serverHistory).toBeUndefined();
  });
});

describe('bundle hooks ↔ backing store', () => {
  it('bundle action으로 호출한 변경이 historyPreviewStore에 반영 (#1315 physical split)', () => {
    const { result } = renderHook(() => useHistoryPreview());
    result.current.setPreviewVersion(42);
    expect(useHistoryPreviewStore.getState().previewVersion).toBe(42);
    expect(useHistoryPreviewStore.getState().isPreviewMode).toBe(true);
    result.current.exitPreviewMode();
    expect(useHistoryPreviewStore.getState().previewVersion).toBeNull();
    expect(useHistoryPreviewStore.getState().isPreviewMode).toBe(false);
  });
});
