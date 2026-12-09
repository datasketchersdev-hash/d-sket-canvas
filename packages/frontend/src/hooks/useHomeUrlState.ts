/**
 * useHomeUrlState - Home 페이지 URL 상태 관리 훅
 * URL 검색 파라미터 파싱, 유효성 검증, 업데이트 핸들러를 제공합니다.
 */

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

type SortBy = 'name' | 'createdAt' | 'updatedAt';
type SortOrder = 'ASC' | 'DESC';

const VALID_SORT_BY: SortBy[] = ['name', 'createdAt', 'updatedAt'];
const VALID_SORT_ORDER: SortOrder[] = ['ASC', 'DESC'];

export function useHomeUrlState() {
  const [searchParams, setSearchParams] = useSearchParams();

  // URL state
  const folderId = searchParams.get('folderId') || null;
  const searchQuery = searchParams.get('search') || '';
  const pageRaw = parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  const sortByRaw = searchParams.get('sortBy') as SortBy | null;
  const sortOrderRaw = searchParams.get('sortOrder') as SortOrder | null;
  const sortBy: SortBy = sortByRaw && VALID_SORT_BY.includes(sortByRaw) ? sortByRaw : 'updatedAt';
  const sortOrder: SortOrder = sortOrderRaw && VALID_SORT_ORDER.includes(sortOrderRaw) ? sortOrderRaw : 'DESC';

  // Local search input (debounced → URL)
  const [searchInput, setSearchInput] = useState(searchQuery);

  // FE-TEMPLATE-001: Layout 헤더 "새 캔버스" → ?openTemplate=1 경유로 모달 트리거
  const [templateParamConsumed, setTemplateParamConsumed] = useState(false);
  useEffect(() => {
    if (searchParams.get('openTemplate') === '1') {
      setTemplateParamConsumed(true);
      const params = new URLSearchParams(searchParams);
      params.delete('openTemplate');
      setSearchParams(params, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Debounced search — 300ms
  // searchParams는 effect body에서 새 URLSearchParams 시드로만 사용 — deps에 넣으면
  // setSearchParams가 새 객체로 갱신할 때마다 effect re-run되어 무한 디바운스 루프 위험.
  // 의도: searchInput 변경에만 반응. setSearchParams는 stable이라 deps에 포함.
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams(searchParams);
      if (searchInput) {
        params.set('search', searchInput);
        params.delete('folderId');
        params.set('page', '1');
      } else {
        params.delete('search');
      }
      setSearchParams(params, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 위 주석 참조
  }, [searchInput, setSearchParams]);

  // Param update helpers
  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null) params.delete(key);
        else params.set(key, value);
      }
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const navigateToFolder = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams();
      if (id) params.set('folderId', id);
      params.set('page', '1');
      if (sortBy !== 'updatedAt') params.set('sortBy', sortBy);
      if (sortOrder !== 'DESC') params.set('sortOrder', sortOrder);
      setSearchParams(params, { replace: true });
      setSearchInput('');
    },
    [sortBy, sortOrder, setSearchParams],
  );

  const handleSort = useCallback(
    (newSortBy: SortBy) => {
      if (newSortBy === sortBy) {
        updateParams({ sortOrder: sortOrder === 'ASC' ? 'DESC' : 'ASC', page: '1' });
      } else {
        updateParams({ sortBy: newSortBy, sortOrder: 'DESC', page: '1' });
      }
    },
    [sortBy, sortOrder, updateParams],
  );

  const handlePageChange = useCallback(
    (p: number) => updateParams({ page: p.toString() }),
    [updateParams],
  );

  return {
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
  };
}
