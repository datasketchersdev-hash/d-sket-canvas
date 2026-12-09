/**
 * useTreeContext Unit Tests — #1273 MVVM ViewModel
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { TreeContext, useTreeContext, type TreeContextValue } from '../useTreeContext';

describe('useTreeContext', () => {
  it('returns empty object by default and exposes provided value when wrapped in TreeContext.Provider', () => {
    // Default (no provider) — empty object
    const { result: defaultResult } = renderHook(() => useTreeContext());
    expect(defaultResult.current).toEqual({});

    // With provider — exposes provided callbacks
    const onFolderSelect = vi.fn();
    const onRenameCanvas = vi.fn();
    const value: TreeContextValue = { onFolderSelect, onRenameCanvas };

    const wrapper = ({ children }: { children: ReactNode }) => (
      <TreeContext.Provider value={value}>{children}</TreeContext.Provider>
    );

    const { result } = renderHook(() => useTreeContext(), { wrapper });
    expect(result.current.onFolderSelect).toBe(onFolderSelect);
    expect(result.current.onRenameCanvas).toBe(onRenameCanvas);
  });
});
