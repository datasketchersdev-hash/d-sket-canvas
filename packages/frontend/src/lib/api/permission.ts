/**
 * Permission API Client
 * API functions for workspace, team, and canvas permission management
 */

import { api } from './client';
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
  AccessShareLinkResponse,
} from '@/types/permission';

// ============================================
// Workspace API
// ============================================

/**
 * Get default workspace for current user (creates if not exists)
 */
export async function getDefaultWorkspace(): Promise<Workspace> {
  return api.get<Workspace>('/workspaces/default');
}

/**
 * Get all workspaces for current user
 */
export async function getWorkspaces(): Promise<{ workspaces: Workspace[] }> {
  return api.get<{ workspaces: Workspace[] }>('/workspaces');
}

/**
 * Get a single workspace by ID
 */
export async function getWorkspace(workspaceId: string): Promise<{ workspace: Workspace }> {
  return api.get<{ workspace: Workspace }>(`/workspaces/${workspaceId}`);
}

// ============================================
// Team API
// ============================================

/**
 * Get all teams in a workspace
 */
export async function getTeams(workspaceId: string): Promise<{ teams: Team[] }> {
  return api.get<{ teams: Team[] }>(`/workspaces/${workspaceId}/teams`);
}

/**
 * Get a single team
 */
export async function getTeam(teamId: string): Promise<{ team: Team }> {
  return api.get<{ team: Team }>(`/teams/${teamId}`);
}

/**
 * Create a new team
 */
export async function createTeam(data: CreateTeamDto): Promise<{ team: Team }> {
  return api.post<{ team: Team }>(`/workspaces/${data.workspaceId}/teams`, data);
}

/**
 * Update a team
 */
export async function updateTeam(teamId: string, data: UpdateTeamDto): Promise<{ team: Team }> {
  return api.patch<{ team: Team }>(`/teams/${teamId}`, data);
}

/**
 * Delete a team
 */
export async function deleteTeam(teamId: string): Promise<void> {
  return api.delete(`/teams/${teamId}`);
}

// ============================================
// Team Members API
// ============================================

/**
 * Get all members of a team
 */
export async function getTeamMembers(teamId: string): Promise<{ members: TeamMember[] }> {
  return api.get<{ members: TeamMember[] }>(`/teams/${teamId}/members`);
}

/**
 * Add a member to team
 */
export async function addTeamMember(
  teamId: string,
  data: AddTeamMemberDto
): Promise<{ member: TeamMember }> {
  return api.post<{ member: TeamMember }>(`/teams/${teamId}/members`, data);
}

/**
 * Update a team member's role
 */
export async function updateTeamMember(
  teamId: string,
  memberId: string,
  data: UpdateTeamMemberDto
): Promise<{ member: TeamMember }> {
  return api.patch<{ member: TeamMember }>(`/teams/${teamId}/members/${memberId}`, data);
}

/**
 * Remove a member from team
 */
export async function removeTeamMember(teamId: string, memberId: string): Promise<void> {
  return api.delete(`/teams/${teamId}/members/${memberId}`);
}

// ============================================
// Canvas Permissions API
// ============================================

/**
 * Get all permissions for a canvas
 */
export async function getCanvasPermissions(
  canvasId: string
): Promise<{ permissions: CanvasPermission[] }> {
  return api.get<{ permissions: CanvasPermission[] }>(`/canvas/${canvasId}/permissions`);
}

/**
 * Grant permission to a canvas
 */
export async function grantCanvasPermission(
  canvasId: string,
  data: GrantCanvasPermissionDto
): Promise<{ permission: CanvasPermission }> {
  return api.post<{ permission: CanvasPermission }>(`/canvas/${canvasId}/permissions`, data);
}

/**
 * Update a canvas permission
 */
export async function updateCanvasPermission(
  canvasId: string,
  permissionId: string,
  data: UpdateCanvasPermissionDto
): Promise<{ permission: CanvasPermission }> {
  return api.patch<{ permission: CanvasPermission }>(
    `/canvas/${canvasId}/permissions/${permissionId}`,
    data
  );
}

/**
 * Revoke a canvas permission
 */
export async function revokeCanvasPermission(
  canvasId: string,
  permissionId: string
): Promise<void> {
  return api.delete(`/canvas/${canvasId}/permissions/${permissionId}`);
}

// ============================================
// Share Links API
// ============================================

/**
 * Get all share links for a canvas
 */
export async function getShareLinks(canvasId: string): Promise<{ links: ShareLink[] }> {
  return api.get<{ links: ShareLink[] }>(`/canvas/${canvasId}/share-links`);
}

/**
 * Create a share link
 */
export async function createShareLink(
  canvasId: string,
  data: CreateShareLinkDto
): Promise<{ link: ShareLink }> {
  return api.post<{ link: ShareLink }>(`/canvas/${canvasId}/share-links`, data);
}

/**
 * Update a share link
 */
export async function updateShareLink(
  canvasId: string,
  linkId: string,
  data: UpdateShareLinkDto
): Promise<{ link: ShareLink }> {
  return api.patch<{ link: ShareLink }>(`/canvas/${canvasId}/share-links/${linkId}`, data);
}

/**
 * Delete a share link
 */
export async function deleteShareLink(canvasId: string, linkId: string): Promise<void> {
  return api.delete(`/canvas/${canvasId}/share-links/${linkId}`);
}

/**
 * Access a share link (get canvas info)
 */
export async function accessShareLink(
  token: string,
  password?: string
): Promise<AccessShareLinkResponse> {
  return api.post<AccessShareLinkResponse>('/share-links/access', { token, password });
}

// ============================================
// Invitations API
// ============================================

/**
 * Get pending invitations for current user
 */
export async function getPendingInvitations(): Promise<{ invitations: Invitation[] }> {
  return api.get<{ invitations: Invitation[] }>('/invitations/pending');
}

/**
 * Get sent invitations from current user's perspective
 */
export async function getSentInvitations(): Promise<{ invitations: Invitation[] }> {
  return api.get<{ invitations: Invitation[] }>('/invitations/sent');
}

/**
 * Get invitation by token
 */
export async function getInvitation(token: string): Promise<{ invitation: Invitation }> {
  return api.get<{ invitation: Invitation }>(`/invitations/${token}`);
}

/**
 * Accept an invitation
 */
export async function acceptInvitation(token: string): Promise<{ success: boolean }> {
  return api.post<{ success: boolean }>(`/invitations/${token}/accept`);
}

/**
 * Decline an invitation
 */
export async function declineInvitation(token: string): Promise<{ success: boolean }> {
  return api.post<{ success: boolean }>(`/invitations/${token}/decline`);
}

/**
 * Resend an invitation (for workspace/team admins)
 */
export async function resendInvitation(invitationId: string): Promise<{ success: boolean }> {
  return api.post<{ success: boolean }>(`/invitations/${invitationId}/resend`);
}

/**
 * Cancel an invitation (for workspace/team admins)
 */
export async function cancelInvitation(invitationId: string): Promise<void> {
  return api.delete(`/invitations/${invitationId}`);
}

// ============================================
// Search API
// ============================================

/**
 * Search users by email for invitation
 */
export async function searchUsersByEmail(
  email: string
): Promise<{ users: Array<{ id: string; email: string; name: string; avatar?: string }> }> {
  return api.get<{ users: Array<{ id: string; email: string; name: string; avatar?: string }> }>(
    `/users/search?email=${encodeURIComponent(email)}`
  );
}

// ============================================
// Permission API object for convenience
// ============================================

export const permissionApi = {
  // Workspaces
  getDefaultWorkspace,
  getWorkspaces,
  getWorkspace,

  // Teams
  getTeams,
  getTeam,
  createTeam,
  updateTeam,
  deleteTeam,

  // Team Members
  getTeamMembers,
  addTeamMember,
  updateTeamMember,
  removeTeamMember,

  // Canvas Permissions
  getCanvasPermissions,
  grantCanvasPermission,
  updateCanvasPermission,
  revokeCanvasPermission,

  // Share Links
  getShareLinks,
  createShareLink,
  updateShareLink,
  deleteShareLink,
  accessShareLink,

  // Invitations
  getPendingInvitations,
  getSentInvitations,
  getInvitation,
  acceptInvitation,
  declineInvitation,
  resendInvitation,
  cancelInvitation,

  // Search
  searchUsersByEmail,
};

export default permissionApi;
