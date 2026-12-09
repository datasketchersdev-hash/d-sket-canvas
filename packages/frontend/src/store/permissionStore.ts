/**
 * Permission Store — 슬라이스 조합
 *
 * 도메인별 슬라이스:
 *   - workspaceSlice:          워크스페이스 조회 및 설정
 *   - teamSlice:               팀 CRUD 및 팀 멤버 관리
 *   - canvasPermissionSlice:   캔버스 접근 권한 조회/부여/수정/취소
 *   - shareLinkSlice:          공유 링크 CRUD 및 초대 수락/거절
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import {
  createWorkspaceSlice,
  createTeamSlice,
  createCanvasPermissionSlice,
  createShareLinkSlice,
  type PermissionStore,
  type FullPermissionState,
} from './permission';

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

const initialState: FullPermissionState = {
  // Workspace
  currentWorkspace: null,
  workspacesLoading: false,
  workspacesError: null,

  // Team
  teams: [],
  currentTeam: null,
  teamMembers: [],
  teamsLoading: false,
  teamsError: null,

  // Canvas permissions
  canvasPermissions: [],
  permissionsLoading: false,
  permissionsError: null,

  // Share links
  shareLinks: [],
  shareLinksLoading: false,
  shareLinksError: null,

  // Invitations
  pendingInvitations: [],
  invitationsLoading: false,
  invitationsError: null,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const usePermissionStore = create<PermissionStore>()(
  devtools(
    (set, get) => ({
      ...initialState,
      ...createWorkspaceSlice(set, get),
      ...createTeamSlice(set, get),
      ...createCanvasPermissionSlice(set, get),
      ...createShareLinkSlice(set, get),

      clearError: () => {
        set(
          {
            workspacesError: null,
            teamsError: null,
            permissionsError: null,
            shareLinksError: null,
            invitationsError: null,
          },
          false,
          'clearError'
        );
      },

      reset: () => {
        set(initialState, false, 'reset');
      },
    }),
    { name: 'permission-store' }
  )
);

// ---------------------------------------------------------------------------
// Selector hooks for optimized re-renders
// ---------------------------------------------------------------------------

export const useCurrentWorkspace = () => usePermissionStore((state) => state.currentWorkspace);
export const useWorkspacesLoading = () => usePermissionStore((state) => state.workspacesLoading);
export const useTeams = () => usePermissionStore((state) => state.teams);
export const useCurrentTeam = () => usePermissionStore((state) => state.currentTeam);
export const useTeamMembers = () => usePermissionStore((state) => state.teamMembers);
export const useCanvasPermissions = () => usePermissionStore((state) => state.canvasPermissions);
export const useShareLinks = () => usePermissionStore((state) => state.shareLinks);
export const usePendingInvitations = () =>
  usePermissionStore((state) => state.pendingInvitations);
