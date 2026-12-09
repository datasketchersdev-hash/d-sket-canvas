/**
 * useCanvasContextMenu Unit Tests — #1272, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 isDeleteDialogOpen=false
 * 2. handleDeleteClick → isDeleteDialogOpen=true
 * 3. handleDeleteConfirm → onDelete 호출 + isDeleteDialogOpen=false
 * 4. handleDeleteConfirm — onDelete 미제공 시 에러 없이 close
 * 5. setIsDeleteDialogOpen passthrough
 * 6. deleteDescription 포맷 — "Are you sure you want to delete \"<canvasName>\"? This action cannot be undone."
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import { useCanvasContextMenu } from '../useCanvasContextMenu';

describe('useCanvasContextMenu', () => {
  it('manages delete-confirmation state and exposes the formatted description', () => {
    const onDelete = vi.fn();
    const { result } = renderHook(() =>
      useCanvasContextMenu({ canvasName: 'My Plan', onDelete }),
    );

    // 1. Initial state.
    expect(result.current.isDeleteDialogOpen).toBe(false);

    // 6. Description format.
    expect(result.current.deleteDescription).toBe(
      'Are you sure you want to delete "My Plan"? This action cannot be undone.',
    );

    // 2. handleDeleteClick opens.
    act(() => result.current.handleDeleteClick());
    expect(result.current.isDeleteDialogOpen).toBe(true);

    // 3. handleDeleteConfirm fires onDelete and closes.
    act(() => result.current.handleDeleteConfirm());
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(result.current.isDeleteDialogOpen).toBe(false);

    // 5. setIsDeleteDialogOpen direct passthrough.
    act(() => result.current.setIsDeleteDialogOpen(true));
    expect(result.current.isDeleteDialogOpen).toBe(true);
    act(() => result.current.setIsDeleteDialogOpen(false));
    expect(result.current.isDeleteDialogOpen).toBe(false);
  });

  it('handleDeleteConfirm closes safely when onDelete is undefined', () => {
    const { result } = renderHook(() =>
      useCanvasContextMenu({ canvasName: 'Untitled' }),
    );
    act(() => result.current.handleDeleteClick());
    expect(result.current.isDeleteDialogOpen).toBe(true);
    expect(() => act(() => result.current.handleDeleteConfirm())).not.toThrow();
    expect(result.current.isDeleteDialogOpen).toBe(false);
  });
});
