/**
 * useHomeQueries — Home 페이지 데이터 쿼리 훅
 *
 * breadcrumb(ancestors + currentFolder), 폴더 목록, 캔버스 목록 쿼리를
 * 하나의 훅으로 묶어 Home.tsx의 쿼리 코드를 최소화합니다.
 *
 * 이슈: #540
 */

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousData } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { getCanvases } from '@/lib/api/canvas';
import { folderApi } from '@/lib/api/folder';
import { queryKeys } from '@/lib/queryKeys';
import type { CanvasListParams } from '@/lib/api/canvas';
import type { BreadcrumbItem, CanvasCardData } from './types';
import type { CanvasListItem } from '@/types';

const PAGE_SIZE = 20;

function toCanvasCardData(canvas: CanvasListItem): CanvasCardData {
  return {
    id: canvas.id,
    name: canvas.name,
    description: canvas.description,
    updatedAt: canvas.updatedAt,
    starred: false,
    nodeCount: canvas.nodeCount ?? 0,
    thumbnail: canvas.thumbnailUrl ?? null,
    folderId: canvas.folderId ?? null,
  };
}

interface UseHomeQueriesOptions {
  workspaceId: string | undefined;
  folderId: string | null;
  searchQuery: string;
  page: number;
  sortBy: 'name' | 'createdAt' | 'updatedAt';
  sortOrder: 'ASC' | 'DESC';
}

export function useHomeQueries({
  workspaceId,
  folderId,
  searchQuery,
  page,
  sortBy,
  sortOrder,
}: UseHomeQueriesOptions) {
  const { t } = useTranslation('home');

  // ── Breadcrumb ────────────────────────────────────────────────────────────
  const { data: ancestors } = useQuery({
    queryKey: queryKeys.folders.ancestors(folderId ?? ''),
    queryFn: () => folderApi.getFolderAncestors(folderId!),
    enabled: !!folderId,
    staleTime: 2 * 60 * 1000,
  });

  const { data: currentFolder } = useQuery({
    queryKey: queryKeys.folders.detail(folderId ?? ''),
    queryFn: () => folderApi.getFolder(folderId!),
    enabled: !!folderId,
    staleTime: 2 * 60 * 1000,
  });

  const breadcrumb: BreadcrumbItem[] = useMemo(() => {
    const items: BreadcrumbItem[] = [{ id: null, name: t('breadcrumb.home') }];
    if (ancestors) {
      for (const a of ancestors) items.push({ id: a.id, name: a.name });
    }
    if (currentFolder && folderId && !ancestors?.some((a) => a.id === folderId)) {
      items.push({ id: currentFolder.id, name: currentFolder.name });
    }
    return items;
  }, [ancestors, currentFolder, folderId, t]);

  // ── Folders ───────────────────────────────────────────────────────────────
  const { data: folderData, isLoading: foldersLoading } = useQuery({
    queryKey: queryKeys.folders.items(workspaceId ?? '', folderId),
    queryFn: () =>
      folderId
        ? folderApi.getFolderChildren(folderId)
        : folderApi.getRootItems(workspaceId!),
    enabled: !!workspaceId && !searchQuery,
    staleTime: 30 * 1000,
  });

  // ── Canvases ──────────────────────────────────────────────────────────────
  const canvasParams: CanvasListParams = useMemo(() => {
    const params: CanvasListParams = { page, limit: PAGE_SIZE, sortBy, sortOrder };
    if (searchQuery) {
      params.search = searchQuery;
    } else if (folderId) {
      params.folderId = folderId;
    } else {
      params.folderId = null;
    }
    return params;
  }, [page, sortBy, sortOrder, searchQuery, folderId]);

  const {
    data: canvasData,
    isLoading: canvasLoading,
    error: canvasError,
    refetch: refetchCanvases,
  } = useQuery({
    queryKey: [...queryKeys.canvases.list(canvasParams), workspaceId],
    queryFn: () => getCanvases(canvasParams),
    enabled: !!workspaceId || !!searchQuery,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  // ── Derived state ─────────────────────────────────────────────────────────
  const canvases = canvasData?.items?.map(toCanvasCardData) ?? [];
  const totalPages = canvasData?.meta?.totalPages ?? 1;
  const totalCanvasCount = canvasData?.meta?.total ?? 0;
  const folders = !searchQuery ? (folderData?.folders ?? []) : [];
  const isLoading = foldersLoading || canvasLoading;

  return {
    breadcrumb,
    folders,
    canvases,
    totalPages,
    totalCanvasCount,
    isLoading,
    canvasError,
    refetchCanvases,
  };
}
