/**
 * Centralized React Query key factory (#113)
 *
 * 모든 queryKey를 여기서 관리해 오타/불일치를 방지하고
 * invalidate/prefetch 시 일관된 키를 사용합니다.
 *
 * 사용 예:
 *   useQuery({ queryKey: queryKeys.canvases.list(params), ... })
 *   queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() })
 */

import type { CanvasListParams } from './api/canvas';

export const queryKeys = {
  canvases: {
    /** ['canvases'] — canvas 목록 쿼리 prefix (list 쿼리 일괄 invalidate 시 사용) */
    all: () => ['canvases'] as const,
    /** ['canvases', params] — 페이지/검색/정렬 파라미터 포함 목록 */
    list: (params: CanvasListParams) => ['canvases', params] as const,
    /** ['canvas', id] — 단일 캔버스 상세 (Editor, prefetch 용) */
    detail: (id: string) => ['canvas', id] as const,
  },
  folders: {
    /**
     * ['folder'] — 모든 folder 관련 쿼리 공통 prefix
     * 계층 구조: ['folder', <kind>, ...] 로 통일해 일괄 invalidate 가능
     * invalidateQueries({ queryKey: queryKeys.folders.all() }) → 모든 폴더 쿼리 무효화
     */
    all: () => ['folder'] as const,
    /** ['folder', 'items', workspaceId, folderId] — 폴더 내 목록 (하위 폴더 + 캔버스) */
    items: (workspaceId: string, folderId: string | null | undefined) =>
      ['folder', 'items', workspaceId, folderId ?? null] as const,
    /** ['folder', 'detail', id] — 단일 폴더 상세 */
    detail: (id: string) => ['folder', 'detail', id] as const,
    /** ['folder', 'ancestors', id] — 브레드크럼 경로 */
    ancestors: (id: string) => ['folder', 'ancestors', id] as const,
    /** ['folder', 'tree', workspaceId] — 전체 트리 */
    tree: (workspaceId: string) => ['folder', 'tree', workspaceId] as const,
  },
  subscription: {
    /** ['subscription', 'current'] — 현재 구독 정보 */
    current: () => ['subscription', 'current'] as const,
    /** ['subscription', 'usage'] — 구독 + 사용량 (#924) */
    usage: () => ['subscription', 'usage'] as const,
    /** ['subscription', 'plans'] — 가능한 plan 목록 (#1317 E-3) */
    plans: () => ['subscription', 'plans'] as const,
  },
  billing: {
    /** ['billing', 'summary'] — 결제 요약 (#924) */
    summary: () => ['billing', 'summary'] as const,
  },
  payment: {
    /** ['payment', 'credit-packages'] — 크레딧 패키지 목록 (#1317 E-3) */
    creditPackages: () => ['payment', 'credit-packages'] as const,
  },
  aiKeys: {
    /** ['ai-keys'] — 등록된 AI API 키 목록 */
    all: () => ['ai-keys'] as const,
  },
} as const;
