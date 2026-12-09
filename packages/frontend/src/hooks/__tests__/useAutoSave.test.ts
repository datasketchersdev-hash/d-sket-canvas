import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoSave } from '../useAutoSave';
import { useCanvasStore } from '@/store/canvasStore';
import { useHistoryStore } from '@/store/historyStore';

const delay = 100;

function addNode(id: string) {
  act(() => {
    useCanvasStore.getState().addNode({
      id,
      position: { x: 0, y: 0 },
      type: 'text',
      data: { type: 'text', text: id },
    });
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function wouldWarnOnUnload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

async function hideTab() {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

describe('useAutoSave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useCanvasStore.getState().clearCanvas();
    useHistoryStore.getState().reset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('debounces successive edits and clears the unload warning after success', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useAutoSave({ delay, onSave }));
    expect(wouldWarnOnUnload()).toBe(false);
    addNode('first');
    await advance(delay - 1);
    addNode('second');
    expect(wouldWarnOnUnload()).toBe(true);
    await advance(delay - 1);
    expect(onSave).not.toHaveBeenCalled();
    await advance(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(wouldWarnOnUnload()).toBe(false);
    expect(useCanvasStore.getState().isDirty).toBe(false);
  });

  it('saves edits made during an in-flight save as a second request', async () => {
    let finish!: () => void;
    const firstSave = new Promise<void>((resolve) => { finish = resolve; });
    const onSave = vi.fn()
      .mockReturnValueOnce(firstSave)
      .mockResolvedValue(undefined);
    const onSaveStart = vi.fn();
    const onSaveComplete = vi.fn();
    renderHook(() => useAutoSave({ delay, onSave, onSaveStart, onSaveComplete }));
    addNode('first');
    await advance(delay);
    expect(useCanvasStore.getState().isSaving).toBe(true);
    expect(wouldWarnOnUnload()).toBe(true);
    addNode('second');
    await advance(delay);
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSaveStart).toHaveBeenCalledTimes(2);
    expect(onSaveComplete).toHaveBeenCalledTimes(2);
    expect(useCanvasStore.getState().isSaving).toBe(false);
  });

  it('ignores completion from the previous canvas while the next canvas is saving', async () => {
    let finishA!: () => void;
    let finishB!: () => void;
    const onSaveA = vi.fn(() => new Promise<void>((resolve) => { finishA = resolve; }));
    const onSaveB = vi.fn(() => new Promise<void>((resolve) => { finishB = resolve; }));
    const onSaveComplete = vi.fn();
    const viewport = { x: 0, y: 0, zoom: 1 };
    useCanvasStore.getState().setCanvas('first', 'First', [], [], viewport);
    const { rerender } = renderHook(({ onSave }) => useAutoSave({ delay, onSave, onSaveComplete }), {
      initialProps: { onSave: onSaveA },
    });
    addNode('edit-first');
    await advance(delay);
    expect(onSaveA).toHaveBeenCalledOnce();

    act(() => useCanvasStore.getState().setCanvas('second', 'Second', [], [], viewport));
    rerender({ onSave: onSaveB });
    addNode('edit-second');
    await advance(delay);
    expect(onSaveB).toHaveBeenCalledOnce();
    expect(useCanvasStore.getState().isSaving).toBe(true);
    const lastSavedVersion = useHistoryStore.getState().lastSavedVersion;

    await act(async () => { finishA(); });
    expect(useCanvasStore.getState().isSaving).toBe(true);
    expect(useHistoryStore.getState().lastSavedVersion).toBe(lastSavedVersion);
    expect(onSaveComplete).not.toHaveBeenCalled();

    await act(async () => { finishB(); });
    expect(useCanvasStore.getState().isSaving).toBe(false);
    expect(onSaveComplete).toHaveBeenCalledOnce();
  });

  it('flushes pending edits on tab hide without saving twice', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useAutoSave({ delay, onSave }));
    addNode('first');
    await hideTab();
    expect(onSave).toHaveBeenCalledTimes(1);
    await advance(delay);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed save dirty and lets the user retry immediately', async () => {
    const error = new Error('Network unavailable');
    const onSave = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(undefined);
    const onSaveError = vi.fn();
    const { result } = renderHook(() => useAutoSave({ delay, onSave, onSaveError }));
    addNode('first');
    await advance(delay);
    expect(onSaveError).toHaveBeenCalledWith(error);
    expect(wouldWarnOnUnload()).toBe(true);
    expect(useCanvasStore.getState().isDirty).toBe(true);
    await act(async () => { await result.current.saveNow(); });
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(wouldWarnOnUnload()).toBe(false);
  });

  it('respects 429 backoff even when the tab is hidden or more nodes change', async () => {
    const error = Object.assign(new Error('Rate limited'), { status: 429 });
    const onSave = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(undefined);
    const onSaveError = vi.fn();
    renderHook(() => useAutoSave({ delay, onSave, onSaveError }));
    addNode('first');
    await advance(delay);
    expect(onSaveError).toHaveBeenCalledWith(error);
    expect(wouldWarnOnUnload()).toBe(true);
    addNode('second');
    await hideTab();
    await advance(9_999);
    expect(onSave).toHaveBeenCalledTimes(1);
    await advance(2);
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(wouldWarnOnUnload()).toBe(false);
  });

  it('cancels a pending edit and allows an explicit save', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutoSave({ delay, onSave }));
    addNode('first');
    act(() => { result.current.cancelSave(); });
    await advance(delay);
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { await result.current.saveNow(); });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('does not schedule saves or warn on unload when disabled', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useAutoSave({ delay, enabled: false, onSave }));
    addNode('first');
    await hideTab();
    await advance(delay);
    expect(onSave).not.toHaveBeenCalled();
    expect(wouldWarnOnUnload()).toBe(false);
  });
});
