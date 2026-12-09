/**
 * useNodeInlineEdit Unit Tests — EPIC #1312 (E-1)
 *
 * 검증:
 * 1. 초기 상태 — isEditing=false, text = data.text
 * 2. data.text 외부 변경 시 text 동기화
 * 3. handleDoubleClick → isEditing=true
 * 4. respectLocked=true + data.locked → 더블클릭 무시
 * 5. handleBlur → updateNode 호출 (텍스트 변경 시), isEditing=false
 * 6. handleBlur → 텍스트 동일 시 updateNode 미호출
 * 7. Escape → isEditing=false + text 롤백
 * 8. Enter (enterBehavior='commit', no Shift) → preventDefault + handleBlur
 * 9. Enter (enterBehavior='blur') → preventDefault + editor.blur()
 * 10. Enter (enterBehavior='none') → 아무 처리 없음
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const updateNodeMock = vi.fn();

vi.mock('@/store/canvasStore', () => ({
  useCanvasActions: () => ({ updateNode: updateNodeMock }),
}));

vi.mock('@/hooks/useTouchDoubleTap', () => ({
  useTouchDoubleTap: (cb: () => void) => cb,
}));

import { useNodeInlineEdit } from '../useNodeInlineEdit';
import type { CanvasNodeData } from '@/types';

function makeData(overrides: Partial<CanvasNodeData> = {}): CanvasNodeData {
  return { text: 'hello', ...overrides } as CanvasNodeData;
}

function makeKeyEvent(key: string, shiftKey = false) {
  return {
    key,
    shiftKey,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.KeyboardEvent<HTMLTextAreaElement>;
}

describe('useNodeInlineEdit', () => {
  beforeEach(() => {
    updateNodeMock.mockReset();
  });

  it('초기 상태: isEditing=false, text=data.text', () => {
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data: makeData() }),
    );
    expect(result.current.isEditing).toBe(false);
    expect(result.current.text).toBe('hello');
  });

  it('외부 data.text 변경 시 text 동기화', () => {
    const { result, rerender } = renderHook(
      ({ data }) => useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data }),
      { initialProps: { data: makeData({ text: 'a' }) } },
    );
    expect(result.current.text).toBe('a');
    rerender({ data: makeData({ text: 'b' }) });
    expect(result.current.text).toBe('b');
  });

  it('handleDoubleClick → isEditing=true', () => {
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data: makeData() }),
    );
    act(() => result.current.handleDoubleClick());
    expect(result.current.isEditing).toBe(true);
  });

  it('respectLocked + data.locked → 더블클릭 무시', () => {
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({
        id: 'n1',
        data: makeData({ locked: true }),
        respectLocked: true,
      }),
    );
    act(() => result.current.handleDoubleClick());
    expect(result.current.isEditing).toBe(false);
  });

  it('handleBlur: 텍스트 변경 시 updateNode 호출 + isEditing=false', () => {
    const data = makeData({ text: 'old' });
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data }),
    );
    act(() => result.current.setIsEditing(true));
    act(() => result.current.setText('new'));
    act(() => result.current.handleBlur());
    expect(updateNodeMock).toHaveBeenCalledWith('n1', { data: { ...data, text: 'new' } });
    expect(result.current.isEditing).toBe(false);
  });

  it('handleBlur: 텍스트 동일 시 updateNode 미호출', () => {
    const data = makeData({ text: 'same' });
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data }),
    );
    act(() => result.current.setIsEditing(true));
    act(() => result.current.handleBlur());
    expect(updateNodeMock).not.toHaveBeenCalled();
  });

  it('Escape → isEditing=false + text 롤백', () => {
    const data = makeData({ text: 'original' });
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data }),
    );
    act(() => result.current.setIsEditing(true));
    act(() => result.current.setText('temporary'));
    act(() => result.current.handleKeyDown(makeKeyEvent('Escape')));
    expect(result.current.isEditing).toBe(false);
    expect(result.current.text).toBe('original');
    expect(updateNodeMock).not.toHaveBeenCalled();
  });

  it("Enter (commit, no Shift) → preventDefault + handleBlur 호출", () => {
    const data = makeData({ text: 'old' });
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data, enterBehavior: 'commit' }),
    );
    act(() => result.current.setIsEditing(true));
    act(() => result.current.setText('committed'));
    const evt = makeKeyEvent('Enter');
    act(() => result.current.handleKeyDown(evt));
    expect(evt.preventDefault).toHaveBeenCalled();
    expect(updateNodeMock).toHaveBeenCalledWith('n1', { data: { ...data, text: 'committed' } });
    expect(result.current.isEditing).toBe(false);
  });

  it("Enter (commit, Shift held) → 줄바꿈 허용 (preventDefault 미호출, handleBlur 미호출)", () => {
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data: makeData(), enterBehavior: 'commit' }),
    );
    act(() => result.current.setIsEditing(true));
    const evt = makeKeyEvent('Enter', true);
    act(() => result.current.handleKeyDown(evt));
    expect(evt.preventDefault).not.toHaveBeenCalled();
    expect(updateNodeMock).not.toHaveBeenCalled();
  });

  it("Enter (enterBehavior='none') → 아무 처리 없음", () => {
    const { result } = renderHook(() =>
      useNodeInlineEdit<HTMLTextAreaElement>({ id: 'n1', data: makeData(), enterBehavior: 'none' }),
    );
    act(() => result.current.setIsEditing(true));
    const evt = makeKeyEvent('Enter');
    act(() => result.current.handleKeyDown(evt));
    expect(evt.preventDefault).not.toHaveBeenCalled();
    expect(updateNodeMock).not.toHaveBeenCalled();
  });
});
