import {
  usePermissionStore,
  useCurrentWorkspace,
  useWorkspacesLoading,
  useTeams,
  useCurrentTeam,
  useTeamMembers,
  useCanvasPermissions,
  useShareLinks,
  usePendingInvitations,
} from '@/store/permissionStore';

/**
 * usePermissionVM — permissionStore wrapper (Plan-10 Phase 3 / GitLab #1308 Phase-4).
 *
 * 컴포넌트(View)는 store를 직접 import하지 않고 본 훅으로 workspace/team/permission/invitation 상태/액션에 접근.
 */
export function usePermissionVM() {
  const currentWorkspace = useCurrentWorkspace();
  const workspacesLoading = useWorkspacesLoading();
  const teams = useTeams();
  const currentTeam = useCurrentTeam();
  const teamMembers = useTeamMembers();
  const canvasPermissions = useCanvasPermissions();
  const shareLinks = useShareLinks();
  const pendingInvitations = usePendingInvitations();
  const invitationsLoading = usePermissionStore((s) => s.invitationsLoading);
  const invitationsError = usePermissionStore((s) => s.invitationsError);

  const fetchDefaultWorkspace = usePermissionStore((s) => s.fetchDefaultWorkspace);
  const fetchPendingInvitations = usePermissionStore((s) => s.fetchPendingInvitations);
  const acceptInvitation = usePermissionStore((s) => s.acceptInvitation);
  const declineInvitation = usePermissionStore((s) => s.declineInvitation);

  return {
    currentWorkspace,
    workspacesLoading,
    teams,
    currentTeam,
    teamMembers,
    canvasPermissions,
    shareLinks,
    pendingInvitations,
    invitationsLoading,
    invitationsError,
    fetchDefaultWorkspace,
    fetchPendingInvitations,
    acceptInvitation,
    declineInvitation,
  };
}
