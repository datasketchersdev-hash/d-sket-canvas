/**
 * useHomeVM — Home 페이지 전용 ViewModel 훅.
 *
 * Home.tsx의 URL 상태, 조회 훅, 액션 훅, DnD 훅, 온보딩/모달 상태를
 * 단일 인터페이스로 묶어 화면에서 조합 로직을 줄입니다.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigationType, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useCurrentWorkspace } from '@/store';
import { isWelcomeDismissed } from '@/components/onboarding';
import { queryKeys } from '@/lib/queryKeys';
import { useCanvasDnD } from '@/hooks/useCanvasDnD';
import { useHomeUrlState } from '@/hooks/useHomeUrlState';
import { useHomeActions } from '@/components/home/useHomeActions';
import { useHomeQueries } from '@/components/home/useHomeQueries';
import { snapTopLeftToCursor, type UseCanvasDnDReturn } from '@/hooks/useCanvasDnD';
import type { BreadcrumbItem, CanvasCardData } from '@/components/home/types';
import type { QuickStartType } from '@/components/home';
import type { ViewMode } from '@/components/home/types';

type SortBy = 'name' | 'createdAt' | 'updatedAt';
type SortOrder = 'ASC' | 'DESC';

type HomeQueryData = ReturnType<typeof useHomeQueries>;
type HomeActionState = ReturnType<typeof useHomeActions>;
type DndState = UseCanvasDnDReturn;

export interface UseHomeVMResult {
  workspaceId: string | undefined;
  folderId: string | null;
  searchQuery: string;
  page: number;
  sortBy: SortBy;
  sortOrder: SortOrder;
  searchInput: string;
  setSearchInput: (value: string) => void;
  updateParams: (updates: Record<string, string | null>) => void;
  navigateToFolder: (id: string | null) => void;
  handleSort: (newSortBy: SortBy) => void;
  handlePageChange: (p: number) => void;
  templateParamConsumed: boolean;
  setTemplateParamConsumed: (consumed: boolean) => void;

  breadcrumb: BreadcrumbItem[];
  folders: HomeQueryData['folders'];
  canvases: CanvasCardData[];
  totalPages: number;
  totalCanvasCount: number;
  isLoading: boolean;
  canvasError: HomeQueryData['canvasError'];
  isEmpty: boolean;
  refetchCanvases: HomeQueryData['refetchCanvases'];

  viewMode: ViewMode;
  setViewMode: HomeActionState['setViewMode'];
  planLimits: HomeActionState['planLimits'];
  isAtCanvasLimit: boolean;
  planLimitOpen: boolean;
  setPlanLimitOpen: HomeActionState['setPlanLimitOpen'];
  createCanvasMutation: HomeActionState['createCanvasMutation'];
  handleCreateBlankCanvas: HomeActionState['handleCreateBlankCanvas'];
  handleCreateWithTemplate: () => void;
  handleCanvasCreated: HomeActionState['handleCanvasCreated'];

  activeDrag: DndState['activeDrag'];
  hadDrag: boolean;
  sensors: DndState['sensors'];
  handleDragStart: DndState['handleDragStart'];
  handleDragEnd: DndState['handleDragEnd'];
  handleDragCancel: DndState['handleDragCancel'];

  createFolderOpen: boolean;
  setCreateFolderOpen: (open: boolean) => void;
  closeCreateFolderDialog: () => void;
  isTemplatePickerOpen: boolean;
  setIsTemplatePickerOpen: (open: boolean) => void;
  templateInitialCategory: string | undefined;
  showWelcome: boolean;
  isFromInvite: boolean;

  handleCreateCanvas: () => void;
  handleQuickStart: (type: QuickStartType) => void;
  setDocumentTitle: () => void;
  onWelcomeDismissed: () => void;

  getDragName: (data: Record<string, unknown> | undefined) => string;
  snapTopLeftToCursor: typeof snapTopLeftToCursor;
}

function getDragName(data: Record<string, unknown> | undefined): string {
  if (data && typeof data === 'object' && typeof data.canvasName === 'string') return data.canvasName;
  if (data && typeof data === 'object' && typeof data.name === 'string') return data.name;
  return 'Item';
}

export function useHomeVM(): UseHomeVMResult {
  const { t } = useTranslation('home');
  const queryClient = useQueryClient();
  const navigationType = useNavigationType();
  const currentWorkspace = useCurrentWorkspace();
  const workspaceId = currentWorkspace?.id;

  const {
    folderId,
    searchQuery,
    page,
    sortBy,
    sortOrder,
    searchInput,
    setSearchInput,
    updateParams,
    navigateToFolder,
    handleSort,
    handlePageChange,
    templateParamConsumed,
    setTemplateParamConsumed,
  } = useHomeUrlState();

  const {
    breadcrumb,
    folders,
    canvases,
    totalPages,
    totalCanvasCount,
    isLoading,
    canvasError,
    refetchCanvases,
  } = useHomeQueries({
    workspaceId,
    folderId,
    searchQuery,
    page,
    sortBy,
    sortOrder,
  });

  useEffect(() => {
    if (navigationType === 'POP') {
      void refetchCanvases();
    }
  }, [navigationType, refetchCanvases]);

  const {
    viewMode,
    setViewMode,
    planLimits,
    isAtCanvasLimit,
    planLimitOpen,
    setPlanLimitOpen,
    createCanvasMutation,
    handleCreateBlankCanvas,
    handleCreateWithTemplate: openTemplatePicker,
    handleCanvasCreated,
  } = useHomeActions({ folderId, totalCanvasCount });

  const {
    activeDrag,
    hadDrag,
    sensors,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
  } = useCanvasDnD((key: string) => String(t(key)));

  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [isTemplatePickerOpen, setIsTemplatePickerOpen] = useState(false);
  const [templateInitialCategory, setTemplateInitialCategory] = useState<string | undefined>(undefined);

  const [searchParams, setSearchParams] = useSearchParams();
  const isFromInvite = searchParams.get('from') === 'invite';
  const [showWelcome, setShowWelcome] = useState(() => !isWelcomeDismissed() && !isFromInvite);

  useEffect(() => {
    if (isFromInvite) {
      const params = new URLSearchParams(searchParams);
      params.delete('from');
      setSearchParams(params, { replace: true });
    }
  }, [isFromInvite, searchParams, setSearchParams]);

  useEffect(() => {
    if (templateParamConsumed) {
      setIsTemplatePickerOpen(true);
      setTemplateParamConsumed(false);
    }
  }, [templateParamConsumed, setTemplateParamConsumed]);

  const closeCreateFolderDialog = useCallback(() => {
    setCreateFolderOpen(false);
    queryClient.invalidateQueries({ queryKey: queryKeys.folders.all() });
  }, [queryClient]);

  const handleCreateCanvas = useCallback(() => {
    setTemplateInitialCategory(undefined);
    openTemplatePicker(setIsTemplatePickerOpen);
  }, [openTemplatePicker]);

  const handleQuickStart = useCallback((type: QuickStartType) => {
    setTemplateInitialCategory(type === 'browse' ? undefined : type);
    openTemplatePicker(setIsTemplatePickerOpen);
  }, [openTemplatePicker]);

  const handleCreateWithTemplate = useCallback(() => {
    setTemplateInitialCategory(undefined);
    openTemplatePicker(setIsTemplatePickerOpen);
  }, [openTemplatePicker]);

  const setDocumentTitle = useCallback(() => {
    document.title = `${t('common:appName')} — ${t('common:nav.home')}`;
  }, [t]);

  useEffect(() => {
    setDocumentTitle();
  }, [setDocumentTitle]);

  const onWelcomeDismissed = useCallback(() => {
    setShowWelcome(false);
  }, []);

  return {
    workspaceId,
    folderId,
    searchQuery,
    page,
    sortBy,
    sortOrder,
    searchInput,
    setSearchInput,
    updateParams,
    navigateToFolder,
    handleSort,
    handlePageChange,
    templateParamConsumed,
    setTemplateParamConsumed,
    breadcrumb,
    folders,
    canvases,
    totalPages,
    totalCanvasCount,
    isLoading,
    canvasError,
    isEmpty: !isLoading && folders.length === 0 && canvases.length === 0,
    refetchCanvases,
    viewMode,
    setViewMode,
    planLimits,
    isAtCanvasLimit,
    planLimitOpen,
    setPlanLimitOpen,
    createCanvasMutation,
    handleCreateBlankCanvas,
    handleCreateWithTemplate,
    handleCanvasCreated,
    activeDrag,
    hadDrag,
    sensors,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
    createFolderOpen,
    setCreateFolderOpen,
    closeCreateFolderDialog,
    isTemplatePickerOpen,
    setIsTemplatePickerOpen,
    templateInitialCategory,
    showWelcome,
    isFromInvite,
    handleCreateCanvas,
    handleQuickStart,
    setDocumentTitle,
    onWelcomeDismissed,
    getDragName,
    snapTopLeftToCursor,
  };
}
