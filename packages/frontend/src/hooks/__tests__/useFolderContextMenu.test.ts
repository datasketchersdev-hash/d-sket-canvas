/**
 * useFolderContextMenu Unit Tests — #1271, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 상태 — isDeleteDialogOpen = false
 * 2. handleDeleteClick — isDeleteDialogOpen = true
 * 3. handleDeleteConfirm (성공) — dialog 닫힘, onDelete 호출, success toast
 * 4. handleDeleteConfirm (실패) — dialog 닫힘, error toast
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type * as ReactI18nextModule from 'react-i18next';

// ── i18n mock ─────────────────────────────────────────────────────────────────

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key }),
  };
});

// ── toast mock ────────────────────────────────────────────────────────────────

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('@/store/toastStore', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

import { useFolderContextMenu } from '../useFolderContextMenu';

// ── tests ─────────────────────────────────────────────────────────────────────

describe('useFolderContextMenu', () => {
  const onDelete = vi.fn();

  beforeEach(() => {
    onDelete.mockReset();
    mockToastSuccess.mockClear();
    mockToastError.mockClear();
  });

  it('초기 상태 — isDeleteDialogOpen = false', () => {
    const { result } = renderHook(() =>
      useFolderContextMenu({ folderName: 'Test', onDelete }),
    );
    expect(result.current.isDeleteDialogOpen).toBe(false);
  });

  it('handleDeleteClick — isDeleteDialogOpen = true', () => {
    const { result } = renderHook(() =>
      useFolderContextMenu({ folderName: 'Test', onDelete }),
    );
    act(() => { result.current.handleDeleteClick(); });
    expect(result.current.isDeleteDialogOpen).toBe(true);
  });

  it('handleDeleteConfirm (성공) — dialog 닫힘 + onDelete 호출 + success toast', async () => {
    onDelete.mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useFolderContextMenu({ folderName: 'Test', onDelete }),
    );
    // Open dialog first
    act(() => { result.current.handleDeleteClick(); });
    expect(result.current.isDeleteDialogOpen).toBe(true);

    await act(async () => { await result.current.handleDeleteConfirm(); });

    expect(result.current.isDeleteDialogOpen).toBe(false);
    expect(onDelete).toHaveBeenCalledOnce();
    expect(mockToastSuccess).toHaveBeenCalledOnce();
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it('handleDeleteConfirm (실패) — dialog 닫힘 + error toast', async () => {
    onDelete.mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() =>
      useFolderContextMenu({ folderName: 'Test', onDelete }),
    );
    act(() => { result.current.handleDeleteClick(); });

    await act(async () => { await result.current.handleDeleteConfirm(); });

    expect(result.current.isDeleteDialogOpen).toBe(false);
    expect(mockToastError).toHaveBeenCalledOnce();
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });
});
