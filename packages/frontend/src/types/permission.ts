/**
 * Permission and Sharing Types
 * Types for workspace, team, and canvas permission management
 */

/**
 * Workspace role types
 */
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest';

/**
 * Team role types
 */
export type TeamRole = 'owner' | 'admin' | 'member';

/**
 * Canvas role types
 */
export type CanvasRole = 'owner' | 'editor' | 'commenter' | 'viewer';

/**
 * Workspace entity
 */
export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description?: string;
  logoUrl?: string;
  ownerId: string;
  isDefault?: boolean;
  memberCount: number;
  teamCount: number;
  canvasCount: number;
  plan: 'free' | 'pro' | 'enterprise';
  settings: WorkspaceSettings;
  createdAt: string;
  updatedAt: string;
}

/**
 * Workspace settings
 */
export interface WorkspaceSettings {
  defaultCanvasRole: CanvasRole;
  allowGuestAccess: boolean;
  allowPublicSharing: boolean;
  requireEmailVerification: boolean;
  allowedEmailDomains?: string[];
}

/**
 * Team entity
 */
export interface Team {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  color: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Team member
 */
export interface TeamMember {
  id: string;
  teamId: string;
  userId: string;
  user: TeamMemberUser;
  role: TeamRole;
  joinedAt: string;
}

/**
 * User info for team member display
 */
export interface TeamMemberUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
}

/**
 * Workspace member
 */
export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  user: WorkspaceMemberUser;
  role: WorkspaceRole;
  joinedAt: string;
  lastActiveAt?: string;
}

/**
 * User info for workspace member display
 */
export interface WorkspaceMemberUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
}

/**
 * Canvas permission entry
 */
export interface CanvasPermission {
  id: string;
  canvasId: string;
  type: 'user' | 'team';
  userId?: string;
  teamId?: string;
  user?: CanvasPermissionUser;
  team?: CanvasPermissionTeam;
  role: CanvasRole;
  grantedBy: string;
  grantedAt: string;
}

/**
 * User info for canvas permission display
 */
export interface CanvasPermissionUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
}

/**
 * Team info for canvas permission display
 */
export interface CanvasPermissionTeam {
  id: string;
  name: string;
  color: string;
  memberCount: number;
}

/**
 * Share link entity
 */
export interface ShareLink {
  id: string;
  canvasId: string;
  token: string;
  role: CanvasRole;
  isActive: boolean;
  expiresAt?: string;
  maxUses?: number;
  useCount: number;
  isPasswordProtected: boolean;
  createdBy: string;
  createdAt: string;
}

/**
 * Invitation entity
 */
export interface Invitation {
  id: string;
  type: 'workspace' | 'team' | 'canvas';
  workspaceId?: string;
  teamId?: string;
  canvasId?: string;
  workspace?: InvitationWorkspace;
  team?: InvitationTeam;
  canvas?: InvitationCanvas;
  email: string;
  role: WorkspaceRole | TeamRole | CanvasRole;
  invitedBy: InvitationInviter;
  token: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  expiresAt: string;
  createdAt: string;
}

/**
 * Workspace info for invitation display
 */
export interface InvitationWorkspace {
  id: string;
  name: string;
  logoUrl?: string;
}

/**
 * Team info for invitation display
 */
export interface InvitationTeam {
  id: string;
  name: string;
  color: string;
}

/**
 * Canvas info for invitation display
 */
export interface InvitationCanvas {
  id: string;
  name: string;
  thumbnailUrl?: string;
}

/**
 * Inviter info for invitation display
 */
export interface InvitationInviter {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

/**
 * DTO for creating a team
 */
export interface CreateTeamDto {
  workspaceId: string;
  name: string;
  description?: string;
  color?: string;
}

/**
 * DTO for updating a team
 */
export interface UpdateTeamDto {
  name?: string;
  description?: string;
  color?: string;
}

/**
 * DTO for adding a team member
 */
export interface AddTeamMemberDto {
  userId: string;
  role: TeamRole;
}

/**
 * DTO for updating a team member
 */
export interface UpdateTeamMemberDto {
  role: TeamRole;
}

/**
 * DTO for granting canvas permission
 */
export interface GrantCanvasPermissionDto {
  type: 'user' | 'team';
  userId?: string;
  teamId?: string;
  email?: string; // For inviting by email
  role: CanvasRole;
}

/**
 * DTO for updating canvas permission
 */
export interface UpdateCanvasPermissionDto {
  role: CanvasRole;
}

/**
 * DTO for creating a share link
 */
export interface CreateShareLinkDto {
  role: CanvasRole;
  expiresAt?: string;
  maxUses?: number;
  password?: string;
}

/**
 * DTO for updating a share link
 */
export interface UpdateShareLinkDto {
  isActive?: boolean;
  expiresAt?: string;
  maxUses?: number;
  password?: string;
}

/**
 * Response for accessing share link
 */
export interface AccessShareLinkResponse {
  success: boolean;
  canvas?: {
    id: string;
    name: string;
  };
  role: CanvasRole;
  requiresPassword: boolean;
}

/**
 * Role permission helper types
 */
export interface RolePermissions {
  canEdit: boolean;
  canComment: boolean;
  canView: boolean;
  canShare: boolean;
  canDelete: boolean;
  canManagePermissions: boolean;
}

/**
 * Get permissions for a canvas role
 */
export function getCanvasRolePermissions(role: CanvasRole): RolePermissions {
  switch (role) {
    case 'owner':
      return {
        canEdit: true,
        canComment: true,
        canView: true,
        canShare: true,
        canDelete: true,
        canManagePermissions: true,
      };
    case 'editor':
      return {
        canEdit: true,
        canComment: true,
        canView: true,
        canShare: false,
        canDelete: false,
        canManagePermissions: false,
      };
    case 'commenter':
      return {
        canEdit: false,
        canComment: true,
        canView: true,
        canShare: false,
        canDelete: false,
        canManagePermissions: false,
      };
    case 'viewer':
      return {
        canEdit: false,
        canComment: false,
        canView: true,
        canShare: false,
        canDelete: false,
        canManagePermissions: false,
      };
  }
}

/**
 * Role display labels
 */
export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
};

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
};

export const CANVAS_ROLE_LABELS: Record<CanvasRole, string> = {
  owner: 'Owner',
  editor: 'Can edit',
  commenter: 'Can comment',
  viewer: 'Can view',
};

/**
 * Role descriptions
 */
export const CANVAS_ROLE_DESCRIPTIONS: Record<CanvasRole, string> = {
  owner: 'Full access including delete and manage permissions',
  editor: 'Can edit canvas content',
  commenter: 'Can view and add comments',
  viewer: 'Can only view the canvas',
};
