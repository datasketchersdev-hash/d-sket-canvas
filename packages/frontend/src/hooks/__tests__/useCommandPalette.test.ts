import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import '@/__tests__/i18nForTests';
import { useCommandPalette } from '../useCommandPalette';

vi.mock('@/contexts/NodeTypesContext', () => ({
  useNodeTypes: () => ({
    defaultNodeConfig: {},
  }),
}));

vi.mock('@/hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}));

describe('useCommandPalette', () => {
  it('does not expose the removed AI report action', () => {
    const { result } = renderHook(() =>
      useCommandPalette({
        isOpen: true,
        onClose: vi.fn(),
        onAddNode: vi.fn(),
      }),
    );

    const actionIds = Object.values(result.current.groupedActions)
      .flat()
      .map((action) => action.id);

    expect(actionIds).toContain('ai:generate');
    expect(actionIds).not.toContain('ai:report');
  });
});
