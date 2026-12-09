import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

// vi.mock은 hoisted되므로 mock 내부에서 사용할 변수도 hoisted 영역에 둠
const mocks = vi.hoisted(() => ({
  isWsConnected: true,
  warning: vi.fn(),
  success: vi.fn(),
}));

vi.mock('@/store/collaborationStore', () => ({
  useIsCollaborationConnected: () => mocks.isWsConnected,
}));

vi.mock('@/store/toastStore', () => ({
  toast: { warning: mocks.warning, success: mocks.success },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

import { useEditorWSToast } from '../useEditorWSToast';

describe('useEditorWSToast', () => {
  beforeEach(() => {
    mocks.warning.mockClear();
    mocks.success.mockClear();
    mocks.isWsConnected = true;
  });

  it('does not toast on initial mount when connected', () => {
    renderHook(() => useEditorWSToast());
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('warns when connection drops (true → false)', () => {
    const { rerender } = renderHook(() => useEditorWSToast());
    mocks.isWsConnected = false;
    rerender();
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('successes when connection recovers (false → true)', () => {
    const { rerender } = renderHook(() => useEditorWSToast());
    mocks.isWsConnected = false;
    rerender();
    mocks.isWsConnected = true;
    rerender();
    expect(mocks.success).toHaveBeenCalledTimes(1);
  });

  it('does not announce a first connection as a recovery', () => {
    mocks.isWsConnected = false;
    const { rerender } = renderHook(() => useEditorWSToast());
    mocks.isWsConnected = true;
    rerender();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('does not double-fire on stable connected state', () => {
    const { rerender } = renderHook(() => useEditorWSToast());
    rerender();
    rerender();
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });
});
