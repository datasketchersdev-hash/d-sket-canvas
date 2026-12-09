/**
 * MVVM 훅 테스트용 공유 mock 헬퍼.
 *
 * Zustand store는 hook 형태(`useFooStore()`)로 import되므로 vi.mock으로 모듈 단위 교체.
 * 각 테스트가 동일 패턴 반복하지 않게 자주 쓰는 mock 시그니처를 한 곳에 모아둔다.
 *
 * 사용 예:
 *   import { mockChatStore, mockCanvasSelected } from './__helpers__/storeMocks';
 *   vi.mock('@/store/chatStore', () => mockChatStore({ isOpen: false }));
 */
import { vi } from 'vitest';

// ─── chatStore ─────────────────────────────────────────────────────────────
export interface MockChatStoreState {
  isOpen?: boolean;
  toggleChat?: () => void;
  closeChat?: () => void;
  messages?: unknown[];
  isLoading?: boolean;
  expansionMode?: 'extend' | 'new' | 'modify' | 'sort' | 'chat';
  addMessage?: () => void;
  setLoading?: () => void;
  clearMessages?: () => void;
  setExpansionMode?: () => void;
}

export function mockChatStore(state: MockChatStoreState = {}) {
  const fn = vi.fn(() => ({
    isOpen: false,
    toggleChat: vi.fn(),
    closeChat: vi.fn(),
    messages: [],
    isLoading: false,
    expansionMode: 'extend' as const,
    addMessage: vi.fn(),
    setLoading: vi.fn(),
    clearMessages: vi.fn(),
    setExpansionMode: vi.fn(),
    ...state,
  }));
  return { useChatStore: fn };
}

// ─── canvasStore (selector form) ────────────────────────────────────────────
export interface MockCanvasState {
  selectedNodeIds?: string[];
  nodes?: unknown[];
  edges?: unknown[];
  canUndo?: boolean;
  canRedo?: boolean;
  undo?: () => void;
  redo?: () => void;
}

export function mockCanvasStore(state: MockCanvasState = {}) {
  const merged = {
    selectedNodeIds: [],
    nodes: [],
    edges: [],
    canUndo: false,
    canRedo: false,
    undo: vi.fn(),
    redo: vi.fn(),
    ...state,
  };
  // useCanvasStore is called both as `useCanvasStore()` and `useCanvasStore((s) => s.field)`.
  const useCanvasStore = vi.fn((selector?: (s: typeof merged) => unknown) => {
    if (typeof selector === 'function') return selector(merged);
    return merged;
  });
  return { useCanvasStore };
}

// ─── authStore ─────────────────────────────────────────────────────────────
export function mockAuthStore(user: { id?: string; name?: string } | null = null) {
  const useAuthStore = vi.fn((selector?: (s: { user: typeof user }) => unknown) => {
    const state = { user };
    if (typeof selector === 'function') return selector(state);
    return state;
  });
  return { useAuthStore };
}

// ─── 공통 유틸 ─────────────────────────────────────────────────────────────
/** Zustand selector hook 동작을 흉내내는 universal mock factory */
export function createSelectorHookMock<T extends object>(state: T) {
  return vi.fn((selector?: (s: T) => unknown) => {
    if (typeof selector === 'function') return selector(state);
    return state;
  });
}
