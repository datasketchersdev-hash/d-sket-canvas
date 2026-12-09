/**
 * useMarkdownNode Unit Tests — #1210 MVVM ViewModel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

const mockUpdateNode = vi.fn();
vi.mock('@/store/canvasStore', () => ({
  useCanvasActions: () => ({ updateNode: mockUpdateNode }),
}));

vi.mock('@/hooks/useTouchDoubleTap', () => ({
  useTouchDoubleTap: (cb: () => void) => cb,
}));

import { useMarkdownNode, isSafeHref } from '../mvvm/useMarkdownNode';

describe('useMarkdownNode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  it('isSafeHref + handleDoubleClick lock guard + toggleCheckbox + debounced editor onChange', () => {
    // ── isSafeHref pure helper ──
    expect(isSafeHref('https://x')).toBe(true);
    expect(isSafeHref('http://y')).toBe(true);
    expect(isSafeHref('mailto:a@b')).toBe(true);
    expect(isSafeHref('/path')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref(undefined)).toBe(false);

    // ── locked → handleDoubleClick 가 isEditing 변경 X ──
    const lockedData = { content: '', locked: true } as Parameters<typeof useMarkdownNode>[0]['data'];
    const { result: locked } = renderHook(() =>
      useMarkdownNode({ id: 'n1', data: lockedData }),
    );
    expect(locked.current.isEditing).toBe(false);
    act(() => locked.current.handleDoubleClick());
    expect(locked.current.isEditing).toBe(false);

    // ── unlocked + checkbox toggle ──
    const data = { content: '- [ ] todo\n- [x] done' } as Parameters<typeof useMarkdownNode>[0]['data'];
    const { result } = renderHook(() => useMarkdownNode({ id: 'n2', data }));

    act(() => result.current.handleDoubleClick());
    expect(result.current.isEditing).toBe(true);

    // toggleCheckbox(0) → 첫 번째 ' ' → 'x'
    act(() => result.current.toggleCheckbox(0));
    expect(mockUpdateNode).toHaveBeenLastCalledWith('n2', {
      data: { ...data, content: '- [x] todo\n- [x] done' },
    });
    expect(result.current.content).toBe('- [x] todo\n- [x] done');

    // ── debounced editor onChange (500ms) ──
    mockUpdateNode.mockClear();
    act(() => result.current.handleEditorChange('typing...'));
    expect(result.current.content).toBe('typing...');
    expect(mockUpdateNode).not.toHaveBeenCalled(); // 아직 debounce 중
    act(() => vi.advanceTimersByTime(500));
    expect(mockUpdateNode).toHaveBeenCalledOnce();

    vi.useRealTimers();
  });
});
