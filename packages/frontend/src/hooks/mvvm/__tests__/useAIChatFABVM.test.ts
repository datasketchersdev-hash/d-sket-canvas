import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

const mockToggleChat = vi.fn();

vi.mock('@/store/chatStore', () => ({
  useChatStore: () => ({ isOpen: false, toggleChat: mockToggleChat }),
}));

const mockSelectedNodeIds = vi.fn(() => [] as string[]);

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: (selector: (s: { selectedNodeIds: string[] }) => unknown) =>
    selector({ selectedNodeIds: mockSelectedNodeIds() }),
}));

import { useAIChatFABVM } from '../useAIChatFABVM';

describe('useAIChatFABVM', () => {
  beforeEach(() => {
    mockToggleChat.mockClear();
    mockSelectedNodeIds.mockReturnValue([]);
  });

  it('exposes isOpen + selectedCount + toggleChat from stores', () => {
    mockSelectedNodeIds.mockReturnValue(['n1', 'n2', 'n3']);
    const { result } = renderHook(() => useAIChatFABVM());

    expect(result.current.isOpen).toBe(false);
    expect(result.current.selectedCount).toBe(3);
    expect(typeof result.current.toggleChat).toBe('function');
  });

  it('reflects empty selection as count 0', () => {
    const { result } = renderHook(() => useAIChatFABVM());
    expect(result.current.selectedCount).toBe(0);
  });

  it('toggleChat invokes the chatStore action', () => {
    const { result } = renderHook(() => useAIChatFABVM());
    act(() => result.current.toggleChat());
    expect(mockToggleChat).toHaveBeenCalledTimes(1);
  });
});
