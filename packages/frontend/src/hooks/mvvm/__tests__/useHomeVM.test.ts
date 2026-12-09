import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useHomeVM } from '../useHomeVM';
import { queryKeys } from '@/lib/queryKeys';

const mockUseCurrentWorkspace = vi.fn();
const mockIsWelcomeDismissed = vi.fn();
const mockSetSearchParams = vi.fn();
const mockUseSearchParams = vi.fn(() => [new URLSearchParams(''), mockSetSearchParams]);
const mockUseNavigationType = vi.fn(() => 'PUSH');
const mockT = vi.fn((key: string) => key);
const mockUseHomeUrlState = vi.fn();
const mockUseHomeQueries = vi.fn();
const mockUseHomeActions = vi.fn();
const mockUseCanvasDnD = vi.fn();
const mockQueryClientInvalidate = vi.fn();

vi.mock('@/store', () => ({
  useCurrentWorkspace: () => mockUseCurrentWorkspace(),
}));

vi.mock('@/components/onboarding', () => ({
  isWelcomeDismissed: () => mockIsWelcomeDismissed(),
}));

vi.mock('@/hooks/useHomeUrlState', () => ({
  useHomeUrlState: () => mockUseHomeUrlState(),
}));

vi.mock('@/components/home/useHomeQueries', () => ({
  useHomeQueries: () => mockUseHomeQueries(),
}));

vi.mock('@/components/home/useHomeActions', () => ({
  useHomeActions: () => mockUseHomeActions(),
}));

vi.mock('react-i18next', async () => {
  const actual = await vi.importActual('react-i18next');
  return {
    ...actual,
    useTranslation: () => ({ t: mockT }),
  };
});

vi.mock('@/hooks/useCanvasDnD', async () => {
  const actual = await vi.importActual('@/hooks/useCanvasDnD');
  return {
    ...actual,
    useCanvasDnD: (...args: unknown[]) => mockUseCanvasDnD(...args),
  };
});

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useSearchParams: () => mockUseSearchParams(),
    useNavigationType: () => mockUseNavigationType(),
  };
});

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual('@tanstack/react-query');
  return {
    ...actual,
    useQueryClient: () => ({
      invalidateQueries: (...args: unknown[]) => mockQueryClientInvalidate(...args),
    }),
  };
});

describe('useHomeVM', () => {
  const handleCreateWithTemplate = vi.fn();
  const createCanvasMutation = { isPending: false } as const;

  beforeEach(() => {
    vi.clearAllMocks();

    mockUseCurrentWorkspace.mockReturnValue({ id: 'workspace-1' });
    mockUseNavigationType.mockReturnValue('PUSH');
    mockIsWelcomeDismissed.mockReturnValue(false);
    mockSetSearchParams.mockReset();

    mockUseHomeUrlState.mockReturnValue({
      folderId: 'folder-1',
      searchQuery: '',
      page: 1,
      sortBy: 'updatedAt',
      sortOrder: 'DESC',
      searchInput: '',
      setSearchInput: vi.fn(),
      updateParams: vi.fn(),
      navigateToFolder: vi.fn(),
      handleSort: vi.fn(),
      handlePageChange: vi.fn(),
      templateParamConsumed: false,
      setTemplateParamConsumed: vi.fn(),
    });

    mockUseHomeQueries.mockReturnValue({
      breadcrumb: [{ id: null, name: 'home' }],
      folders: [{ id: 'f1', name: 'Folder' }],
      canvases: [{ id: 'c1', name: 'Canvas', folderId: 'folder-1', updatedAt: '2026-01-01T00:00:00.000Z', nodeCount: 1 }],
      totalPages: 2,
      totalCanvasCount: 7,
      isLoading: false,
      canvasError: null,
      refetchCanvases: vi.fn(),
    });

    mockUseHomeActions.mockReturnValue({
      viewMode: 'grid',
      setViewMode: vi.fn(),
      planLimits: { maxCanvases: 10 } as { maxCanvases: number },
      isAtCanvasLimit: false,
      planLimitOpen: false,
      setPlanLimitOpen: vi.fn(),
      createCanvasMutation,
      handleCreateBlankCanvas: vi.fn(),
      handleCreateWithTemplate,
      handleCanvasCreated: vi.fn(),
    });

    mockUseCanvasDnD.mockReturnValue({
      activeDrag: null,
      hadDrag: false,
      sensors: [],
      handleDragStart: vi.fn(),
      handleDragEnd: vi.fn(),
      handleDragCancel: vi.fn(),
    });

    mockUseSearchParams.mockReturnValue([new URLSearchParams(''), mockSetSearchParams]);
  });

  it('aggregates home state from subhooks', () => {
    const { result } = renderHook(() => useHomeVM());

    expect(result.current.workspaceId).toBe('workspace-1');
    expect(result.current.folderId).toBe('folder-1');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isEmpty).toBe(false);
    expect(result.current.viewMode).toBe('grid');
    expect(result.current.planLimits.maxCanvases).toBe(10);
    expect(result.current.canvases).toHaveLength(1);
  });

  it('shows welcome modal initially when not invite and not dismissed', () => {
    mockIsWelcomeDismissed.mockReturnValue(false);
    const { result } = renderHook(() => useHomeVM());
    expect(result.current.isFromInvite).toBe(false);
    expect(result.current.showWelcome).toBe(true);
  });

  it('consume openTemplate URL flag and open picker through URL state callback', async () => {
    const setTemplateParamConsumed = vi.fn();
    mockUseHomeUrlState.mockReturnValue({
      folderId: 'folder-1',
      searchQuery: '',
      page: 1,
      sortBy: 'updatedAt',
      sortOrder: 'DESC',
      searchInput: '',
      setSearchInput: vi.fn(),
      updateParams: vi.fn(),
      navigateToFolder: vi.fn(),
      handleSort: vi.fn(),
      handlePageChange: vi.fn(),
      templateParamConsumed: true,
      setTemplateParamConsumed,
    });

    const { result } = renderHook(() => useHomeVM());

    await act(async () => {
      await Promise.resolve();
    });

    expect(setTemplateParamConsumed).toHaveBeenCalledWith(false);
    expect(result.current.isTemplatePickerOpen).toBe(true);
  });

  it('hides welcome modal and cleans ?from=invite once at boot', () => {
    mockUseSearchParams.mockReturnValue([
      new URLSearchParams('from=invite'),
      mockSetSearchParams,
    ]);
    const { result } = renderHook(() => useHomeVM());

    expect(result.current.isFromInvite).toBe(true);
    expect(result.current.showWelcome).toBe(false);
    expect(mockSetSearchParams).toHaveBeenCalledTimes(1);
    const called = mockSetSearchParams.mock.calls[0]?.[0] as URLSearchParams | undefined;
    expect(called?.get('from')).toBeNull();
  });

  it('handles quick start selection by opening template picker and setting initial category', async () => {
    handleCreateWithTemplate.mockImplementation((setOpen: (open: boolean) => void) => {
      setOpen(true);
    });
    const { result } = renderHook(() => useHomeVM());

    await act(async () => {
      result.current.handleQuickStart('mindmap');
    });

    expect(result.current.templateInitialCategory).toBe('mindmap');
    expect(handleCreateWithTemplate).toHaveBeenCalled();
    expect(result.current.isTemplatePickerOpen).toBe(true);

    await act(async () => {
      result.current.handleQuickStart('browse');
    });

    expect(result.current.templateInitialCategory).toBe(undefined);
    expect(result.current.isTemplatePickerOpen).toBe(true);
  });

  it('closeCreateFolderDialog closes dialog and invalidates folder query keys', () => {
    const { result } = renderHook(() => useHomeVM());

    act(() => {
      result.current.setCreateFolderOpen(true);
    });
    act(() => {
      result.current.closeCreateFolderDialog();
    });

    expect(result.current.createFolderOpen).toBe(false);
    expect(mockQueryClientInvalidate).toHaveBeenCalledWith({ queryKey: queryKeys.folders.all() });
  });
});
