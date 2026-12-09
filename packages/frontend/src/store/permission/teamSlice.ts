/**
 * Team 슬라이스 — 팀 CRUD 및 팀 멤버 관리
 */

import { permissionApi } from '@/lib/api/permission';
import type {
  Team,
  TeamMember,
  CreateTeamDto,
  UpdateTeamDto,
  AddTeamMemberDto,
  UpdateTeamMemberDto,
} from '@/types/permission';
import type { TeamActions, SliceSet, SliceGet } from './types';

/**
 * #345: Request generation counter for stale-response guard on list fetches.
 */
export let _teamRequestGen = 0;

export function createTeamSlice(set: SliceSet, _get: SliceGet): TeamActions {
  return {
    // ============================================
    // Team CRUD
    // ============================================

    fetchTeams: async (workspaceId: string) => {
      const gen = ++_teamRequestGen;
      set({ teamsLoading: true, teamsError: null }, false, 'fetchTeams/pending');

      try {
        const response = await permissionApi.getTeams(workspaceId);
        if (gen !== _teamRequestGen) return;
        // BUG-SHARE-001: response.teams가 undefined인 경우 빈 배열로 방어
        set({ teams: response.teams ?? [], teamsLoading: false }, false, 'fetchTeams/fulfilled');
      } catch (error) {
        if (gen !== _teamRequestGen) return;
        const message = error instanceof Error ? error.message : 'Failed to fetch teams';
        set({ teamsLoading: false, teamsError: message }, false, 'fetchTeams/rejected');
      }
    },

    fetchTeam: async (teamId: string): Promise<Team> => {
      set({ teamsLoading: true, teamsError: null }, false, 'fetchTeam/pending');

      try {
        const response = await permissionApi.getTeam(teamId);
        set(
          { currentTeam: response.team, teamsLoading: false },
          false,
          'fetchTeam/fulfilled'
        );
        return response.team;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch team';
        set({ teamsLoading: false, teamsError: message }, false, 'fetchTeam/rejected');
        throw error;
      }
    },

    setCurrentTeam: (team) => {
      set({ currentTeam: team }, false, 'setCurrentTeam');
    },

    createTeam: async (data: CreateTeamDto): Promise<Team> => {
      set({ teamsLoading: true, teamsError: null }, false, 'createTeam/pending');

      try {
        const response = await permissionApi.createTeam(data);
        set(
          (state) => ({
            teams: [...state.teams, response.team],
            teamsLoading: false,
          }),
          false,
          'createTeam/fulfilled'
        );
        return response.team;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create team';
        set({ teamsLoading: false, teamsError: message }, false, 'createTeam/rejected');
        throw error;
      }
    },

    updateTeam: async (teamId: string, data: UpdateTeamDto): Promise<Team> => {
      try {
        const response = await permissionApi.updateTeam(teamId, data);
        set(
          (state) => ({
            teams: state.teams.map((t) => (t.id === teamId ? response.team : t)),
            currentTeam:
              state.currentTeam?.id === teamId ? response.team : state.currentTeam,
          }),
          false,
          'updateTeam/fulfilled'
        );
        return response.team;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to update team';
        set({ teamsError: message }, false, 'updateTeam/rejected');
        throw error;
      }
    },

    deleteTeam: async (teamId: string) => {
      try {
        await permissionApi.deleteTeam(teamId);
        set(
          (state) => ({
            teams: state.teams.filter((t) => t.id !== teamId),
            currentTeam: state.currentTeam?.id === teamId ? null : state.currentTeam,
          }),
          false,
          'deleteTeam/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to delete team';
        set({ teamsError: message }, false, 'deleteTeam/rejected');
        throw error;
      }
    },

    // ============================================
    // Team Member Management
    // ============================================

    fetchTeamMembers: async (teamId: string) => {
      const gen = ++_teamRequestGen;
      set({ teamsLoading: true, teamsError: null }, false, 'fetchTeamMembers/pending');

      try {
        const response = await permissionApi.getTeamMembers(teamId);
        if (gen !== _teamRequestGen) return;
        set(
          { teamMembers: response.members, teamsLoading: false },
          false,
          'fetchTeamMembers/fulfilled'
        );
      } catch (error) {
        if (gen !== _teamRequestGen) return;
        const message = error instanceof Error ? error.message : 'Failed to fetch team members';
        set({ teamsLoading: false, teamsError: message }, false, 'fetchTeamMembers/rejected');
      }
    },

    addTeamMember: async (teamId: string, data: AddTeamMemberDto): Promise<TeamMember> => {
      try {
        const response = await permissionApi.addTeamMember(teamId, data);
        set(
          (state) => ({
            teamMembers: [...state.teamMembers, response.member],
          }),
          false,
          'addTeamMember/fulfilled'
        );
        return response.member;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to add team member';
        set({ teamsError: message }, false, 'addTeamMember/rejected');
        throw error;
      }
    },

    updateTeamMember: async (
      teamId: string,
      memberId: string,
      data: UpdateTeamMemberDto
    ): Promise<TeamMember> => {
      try {
        const response = await permissionApi.updateTeamMember(teamId, memberId, data);
        set(
          (state) => ({
            teamMembers: state.teamMembers.map((m) =>
              m.id === memberId ? response.member : m
            ),
          }),
          false,
          'updateTeamMember/fulfilled'
        );
        return response.member;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to update team member';
        set({ teamsError: message }, false, 'updateTeamMember/rejected');
        throw error;
      }
    },

    removeTeamMember: async (teamId: string, memberId: string) => {
      try {
        await permissionApi.removeTeamMember(teamId, memberId);
        set(
          (state) => ({
            teamMembers: state.teamMembers.filter((m) => m.id !== memberId),
          }),
          false,
          'removeTeamMember/fulfilled'
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to remove team member';
        set({ teamsError: message }, false, 'removeTeamMember/rejected');
        throw error;
      }
    },
  };
}
