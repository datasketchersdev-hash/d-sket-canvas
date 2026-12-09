/**
 * useCreateFolderDialog Unit Tests — #1270 MVVM ViewModel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

const mockCreateFolder = vi.fn().mockResolvedValue(undefined);
const mockSetError = vi.fn();

vi.mock('@/store/folderStore', () => ({
  useFolderStore: () => ({
    createFolder: mockCreateFolder,
    isLoading: false,
    error: null,
    setError: mockSetError,
  }),
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn() },
}));

import { useCreateFolderDialog } from '../useCreateFolderDialog';

const makeFormEvent = () =>
  ({ preventDefault: vi.fn() }) as unknown as FormEvent;

const makeChangeEvent = (value: string) =>
  ({ target: { value } }) as unknown as ChangeEvent<HTMLInputElement>;

describe('useCreateFolderDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates name (empty / >100 chars), submits trimmed dto, and exposes displayError', async () => {
    const onClose = vi.fn();
    const { result } = renderHook(() =>
      useCreateFolderDialog({
        isOpen: true,
        onClose,
        workspaceId: 'ws-1',
        parentId: 'parent-1',
      }),
    );

    // 1) 빈 이름 → localError set, createFolder 호출 X
    await act(async () => {
      await result.current.handleSubmit(makeFormEvent());
    });
    expect(result.current.displayError).toBe('Folder name is required');
    expect(mockCreateFolder).not.toHaveBeenCalled();

    // 2) 이름 입력 → localError 클리어
    act(() => result.current.handleNameChange(makeChangeEvent('  My Folder  ')));
    expect(result.current.name).toBe('  My Folder  ');
    expect(result.current.displayError).toBeNull();

    // 3) 정상 제출 → createFolder(workspaceId, dto with trimmed name + parentId) 호출 + onClose
    act(() => result.current.setColor('#abc'));
    act(() => result.current.setIcon('star'));
    await act(async () => {
      await result.current.handleSubmit(makeFormEvent());
    });
    expect(mockCreateFolder).toHaveBeenCalledWith('ws-1', {
      name: 'My Folder',
      parentId: 'parent-1',
      color: '#abc',
      icon: 'star',
    });
    expect(onClose).toHaveBeenCalledOnce();

    // 4) 100자 초과 → localError set, createFolder 추가 호출 X
    mockCreateFolder.mockClear();
    const longName = 'x'.repeat(101);
    act(() => result.current.handleNameChange(makeChangeEvent(longName)));
    await act(async () => {
      await result.current.handleSubmit(makeFormEvent());
    });
    expect(result.current.displayError).toBe('Folder name must be 100 characters or less');
    expect(mockCreateFolder).not.toHaveBeenCalled();
  });
});
