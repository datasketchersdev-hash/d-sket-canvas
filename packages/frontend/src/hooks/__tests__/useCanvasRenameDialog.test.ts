/**
 * useCanvasRenameDialog Unit Tests — #1254, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 name = canvasName
 * 2. handleOpenChange(true) — name을 canvasName으로 리셋
 * 3. handleOpenChange(false) — onClose 호출
 * 4. handleSubmit — name 변경 시 onRename 호출
 * 5. handleSubmit — name 미변경 시 onRename 미호출
 * 6. isSubmitDisabled — 조건별 true/false
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type * as ReactI18nextModule from 'react-i18next';

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return { ...actual, useTranslation: () => ({ t: (k: string) => k }) };
});

import { useCanvasRenameDialog } from '../useCanvasRenameDialog';

const onClose = vi.fn();
const onRename = vi.fn();

const BASE = { canvasName: 'My Canvas', onClose, onRename };

beforeEach(() => { onClose.mockReset(); onRename.mockReset(); });

describe('useCanvasRenameDialog', () => {
  it('초기 name = canvasName', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    expect(result.current.name).toBe('My Canvas');
  });

  it('handleOpenChange(true) — name을 canvasName으로 리셋', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.setName('changed'));
    act(() => result.current.handleOpenChange(true));
    expect(result.current.name).toBe('My Canvas');
  });

  it('handleOpenChange(false) — onClose 호출', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.handleOpenChange(false));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('handleSubmit — name 변경 시 onRename(trimmed) 호출', async () => {
    onRename.mockResolvedValue(undefined);
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.setName('  New Name  '));
    const fakeEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;
    await act(async () => { await result.current.handleSubmit(fakeEvent); });
    expect(onRename).toHaveBeenCalledWith('New Name');
  });

  it('handleSubmit — name 미변경 시 onRename 미호출', async () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    const fakeEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;
    await act(async () => { await result.current.handleSubmit(fakeEvent); });
    expect(onRename).not.toHaveBeenCalled();
  });

  it('isSubmitDisabled — 빈 name → true', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.setName('   '));
    expect(result.current.isSubmitDisabled(false)).toBe(true);
  });

  it('isSubmitDisabled — 변경 없음 → true', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    expect(result.current.isSubmitDisabled(false)).toBe(true);
  });

  it('isSubmitDisabled — isLoading → true', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.setName('New'));
    expect(result.current.isSubmitDisabled(true)).toBe(true);
  });

  it('isSubmitDisabled — 변경됨 + not loading → false', () => {
    const { result } = renderHook(() => useCanvasRenameDialog(BASE));
    act(() => result.current.setName('New Canvas'));
    expect(result.current.isSubmitDisabled(false)).toBe(false);
  });
});
