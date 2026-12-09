/**
 * permissionStore 슬라이스 공통 타입
 */

import type {
  Workspace,
  Team,
  TeamMember,
  CanvasPermission,
  ShareLink,
  Invitation,
  CreateTeamDto,
  UpdateTeamDto,
  AddTeamMemberDto,
  UpdateTeamMemberDto,
  GrantCanvasPermissionDto,
  UpdateCanvasPermissionDto,
  CreateShareLinkDto,
  UpdateShareLinkDto,
} from '@/types/permission';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface WorkspaceState {
  currentWorkspace: Workspace | null;
  workspacesLoading: boolean;
  workspacesError: string | null;
}

export interface TeamState {
  teams: Team[];
  currentTeam: Team | null;
  teamMembers: TeamMember[];
  teamsLoading: boolean;
  teamsError: string | null;
}

export interface CanvasPermissionState {
  canvasPermissions: CanvasPermission[];
  permissionsLoading: boolean;
  permissionsError: string | null;
}

export interface ShareLinkState {
  shareLinks: ShareLink[];
  shareLinksLoading: boolean;
  shareLinksError: string | null;

  pendingInvitations: Invitation[];
  invitationsLoading: boolean;
  invitationsError: string | null;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export interface WorkspaceActions {
  fetchDefaultWorkspace: () => Promise<void>;
  fetchWorkspace: (workspaceId: string) => Promise<Workspace>;
  setCurrentWorkspace: (workspace: Workspace | null) => void;
}

export interface TeamActions {
  fetchTeams: (workspaceId: string) => Promise<void>;
  fetchTeam: (teamId: string) => Promise<Team>;
  setCurrentTeam: (team: Team | null) => void;
  createTeam: (data: CreateTeamDto) => Promise<Team>;
  updateTeam: (teamId: string, data: UpdateTeamDto) => Promise<Team>;
  deleteTeam: (teamId: string) => Promise<void>;

  fetchTeamMembers: (teamId: string) => Promise<void>;
  addTeamMember: (teamId: string, data: AddTeamMemberDto) => Promise<TeamMember>;
  updateTeamMember: (
    teamId: string,
    memberId: string,
    data: UpdateTeamMemberDto
  ) => Promise<TeamMember>;
  removeTeamMember: (teamId: string, memberId: string) => Promise<void>;
}

export interface CanvasPermissionActions {
  fetchCanvasPermissions: (canvasId: string) => Promise<void>;
  grantCanvasPermission: (
    canvasId: string,
    data: GrantCanvasPermissionDto
  ) => Promise<CanvasPermission>;
  updateCanvasPermission: (
    canvasId: string,
    permissionId: string,
    data: UpdateCanvasPermissionDto
  ) => Promise<CanvasPermission>;
  revokeCanvasPermission: (canvasId: string, permissionId: string) => Promise<void>;
}

export interface ShareLinkActions {
  fetchShareLinks: (canvasId: string) => Promise<void>;
  createShareLink: (canvasId: string, data: CreateShareLinkDto) => Promise<ShareLink>;
  updateShareLink: (
    canvasId: string,
    linkId: string,
    data: UpdateShareLinkDto
  ) => Promise<ShareLink>;
  deleteShareLink: (canvasId: string, linkId: string) => Promise<void>;

  fetchPendingInvitations: () => Promise<void>;
  acceptInvitation: (token: string) => Promise<void>;
  declineInvitation: (token: string) => Promise<void>;
}

export interface UtilityActions {
  clearError: () => void;
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Combined store type
// ---------------------------------------------------------------------------

export type FullPermissionState = WorkspaceState & TeamState & CanvasPermissionState & ShareLinkState;
export type FullPermissionActions = WorkspaceActions & TeamActions & CanvasPermissionActions & ShareLinkActions & UtilityActions;
export type PermissionStore = FullPermissionState & FullPermissionActions;

// ---------------------------------------------------------------------------
// Slice creator signature (devtools 3rd arg)
// ---------------------------------------------------------------------------

/**
 * devtools 미들웨어가 추가하는 3번째 인자(action name)를 포함한 set 시그니처.
 * StoreApi['setState']는 2인자만 허용하므로 직접 정의합니다.
 */
export type SliceSet = {
  (
    partial: PermissionStore | Partial<PermissionStore> | ((state: PermissionStore) => PermissionStore | Partial<PermissionStore>),
    replace?: boolean,
    action?: string,
  ): void;
};
export type SliceGet = () => PermissionStore;
