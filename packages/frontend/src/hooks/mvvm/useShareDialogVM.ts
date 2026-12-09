/**
 * ShareDialog ViewModel
 *
 * 공유 다이얼로그의 모든 상태/액션을 흡수.
 * - permissionStore 결합 (권한 + 공유링크 + 팀 fetch/grant/revoke)
 * - dialog 열림 시 데이터 로드 + 워크스페이스별 팀 로드
 * - HTML export 액션
 * - User/team permissions 분리, teams without access 계산
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  usePermissionStore,
  useCanvasPermissions,
  useShareLinks,
  useCurrentWorkspace,
  useTeams,
} from '@/store/permissionStore';
import type { CanvasRole, CanvasPermission, Team } from '@/types/permission';
import { downloadHtmlExport } from '@/lib/api/canvas';
import { loggers } from '@/lib/logger';

export interface UseShareDialogVMOptions {
  isOpen: boolean;
  canvasId: string;
  canvasName: string;
  currentUserRole?: CanvasRole;
}

export interface UseShareDialogVMResult {
  // 상태
  loadError: string | null;
  isInitialLoading: boolean;
  isCreatingLink: boolean;
  isDownloadingHtml: boolean;
  permissionsLoading: boolean;
  shareLinksLoading: boolean;
  // 데이터
  shareLinks: ReturnType<typeof useShareLinks>;
  userPermissions: CanvasPermission[];
  teamPermissions: CanvasPermission[];
  teamsWithoutAccess: Team[];
  canManagePermissions: boolean;
  // 핸들러
  handleInvite: (email: string, role: CanvasRole) => Promise<void>;
  handleGrantTeamAccess: (teamId: string, role: CanvasRole) => Promise<void>;
  handlePermissionChange: (permissionId: string, role: CanvasRole) => Promise<void>;
  handlePermissionRemove: (permissionId: string) => Promise<void>;
  handleCreateLink: (
    role: CanvasRole,
    options?: { password?: string; expiresAt?: string; maxUses?: number },
  ) => Promise<void>;
  handleUpdateLink: (
    linkId: string,
    data: { isActive?: boolean; expiresAt?: string; maxUses?: number; password?: string },
  ) => Promise<void>;
  handleDeleteLink: (linkId: string) => Promise<void>;
  handleDownloadHtml: () => Promise<void>;
}

export function useShareDialogVM({
  isOpen,
  canvasId,
  canvasName,
  currentUserRole = 'owner',
}: UseShareDialogVMOptions): UseShareDialogVMResult {
  const { t } = useTranslation('common');

  const permissions = useCanvasPermissions();
  const shareLinks = useShareLinks();
  const teams = useTeams();
  const currentWorkspace = useCurrentWorkspace();
  const {
    fetchCanvasPermissions,
    fetchShareLinks,
    fetchTeams,
    grantCanvasPermission,
    updateCanvasPermission,
    revokeCanvasPermission,
    createShareLink,
    updateShareLink,
    deleteShareLink,
    permissionsLoading,
    shareLinksLoading,
  } = usePermissionStore();

  const [isCreatingLink, setIsCreatingLink] = useState(false);
  const [isDownloadingHtml, setIsDownloadingHtml] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(false);

  // Dialog 열릴 때 권한/링크 동시 로드
  useEffect(() => {
    let isMounted = true;
    setLoadError(null);
    if (!(isOpen && canvasId)) return;

    setIsInitialLoading(true);
    void (async () => {
      try {
        await Promise.all([
          fetchCanvasPermissions(canvasId),
          fetchShareLinks(canvasId),
        ]);
      } catch (error) {
        if (isMounted) {
          loggers.api.error('Failed to load sharing data:', error);
          setLoadError(t('error.failedToLoad'));
        }
      } finally {
        if (isMounted) setIsInitialLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isOpen, canvasId, fetchCanvasPermissions, fetchShareLinks, t]);

  // 워크스페이스 변경 시 팀 로드
  useEffect(() => {
    if (isOpen && currentWorkspace?.id) {
      void fetchTeams(currentWorkspace.id);
    }
  }, [isOpen, currentWorkspace?.id, fetchTeams]);

  const handleInvite = useCallback(
    async (email: string, role: CanvasRole) => {
      await grantCanvasPermission(canvasId, { type: 'user', email, role });
    },
    [canvasId, grantCanvasPermission],
  );

  const handleGrantTeamAccess = useCallback(
    async (teamId: string, role: CanvasRole) => {
      await grantCanvasPermission(canvasId, { type: 'team', teamId, role });
    },
    [canvasId, grantCanvasPermission],
  );

  const handlePermissionChange = useCallback(
    async (permissionId: string, role: CanvasRole) => {
      await updateCanvasPermission(canvasId, permissionId, { role });
    },
    [canvasId, updateCanvasPermission],
  );

  const handlePermissionRemove = useCallback(
    async (permissionId: string) => {
      await revokeCanvasPermission(canvasId, permissionId);
    },
    [canvasId, revokeCanvasPermission],
  );

  const handleCreateLink = useCallback(
    async (
      role: CanvasRole,
      options?: { password?: string; expiresAt?: string; maxUses?: number },
    ) => {
      setIsCreatingLink(true);
      try {
        await createShareLink(canvasId, {
          role,
          password: options?.password,
          expiresAt: options?.expiresAt,
          maxUses: options?.maxUses,
        });
      } finally {
        setIsCreatingLink(false);
      }
    },
    [canvasId, createShareLink],
  );

  const handleUpdateLink = useCallback(
    async (
      linkId: string,
      data: { isActive?: boolean; expiresAt?: string; maxUses?: number; password?: string },
    ) => {
      await updateShareLink(canvasId, linkId, data);
    },
    [canvasId, updateShareLink],
  );

  const handleDeleteLink = useCallback(
    async (linkId: string) => {
      await deleteShareLink(canvasId, linkId);
    },
    [canvasId, deleteShareLink],
  );

  const handleDownloadHtml = useCallback(async () => {
    setIsDownloadingHtml(true);
    try {
      await downloadHtmlExport(canvasId, canvasName);
    } catch (error) {
      loggers.api.error('HTML export failed:', error);
    } finally {
      setIsDownloadingHtml(false);
    }
  }, [canvasId, canvasName]);

  // BUG-SHARE-001: API 오류 시 undefined 방어
  const safePermissions = permissions ?? [];
  const safeTeams = teams ?? [];
  const userPermissions = safePermissions.filter((p) => p.type === 'user');
  const teamPermissions = safePermissions.filter((p) => p.type === 'team');
  const teamsWithoutAccess = safeTeams.filter(
    (team) => !teamPermissions.some((p) => p.teamId === team.id),
  );

  return {
    loadError,
    isInitialLoading,
    isCreatingLink,
    isDownloadingHtml,
    permissionsLoading,
    shareLinksLoading,
    shareLinks,
    userPermissions,
    teamPermissions,
    teamsWithoutAccess,
    canManagePermissions: currentUserRole === 'owner',
    handleInvite,
    handleGrantTeamAccess,
    handlePermissionChange,
    handlePermissionRemove,
    handleCreateLink,
    handleUpdateLink,
    handleDeleteLink,
    handleDownloadHtml,
  };
}
