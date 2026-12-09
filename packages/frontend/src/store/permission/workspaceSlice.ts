/**
 * Workspace 슬라이스 — 기본 워크스페이스 조회 및 설정
 */

import { permissionApi } from '@/lib/api/permission';
import type { Workspace } from '@/types/permission';
import type { WorkspaceActions, SliceSet, SliceGet } from './types';

/**
 * #345: Request generation counter — each async action captures a snapshot of
 * this counter before its await. If the counter has been incremented (by reset()
 * or another call) by the time the promise resolves, the result is stale and
 * should not be applied to state.
 */
export let _workspaceRequestGen = 0;

export function createWorkspaceSlice(set: SliceSet, get: SliceGet): WorkspaceActions {
  return {
    fetchDefaultWorkspace: async () => {
      if (get().currentWorkspace) return;
      const gen = ++_workspaceRequestGen;
      set({ workspacesLoading: true, workspacesError: null }, false, 'fetchDefaultWorkspace/pending');

      try {
        const ws = await permissionApi.getDefaultWorkspace();
        if (gen !== _workspaceRequestGen) return;
        set(
          { currentWorkspace: ws, workspacesLoading: false },
          false,
          'fetchDefaultWorkspace/fulfilled'
        );
      } catch (error) {
        if (gen !== _workspaceRequestGen) return;
        const message = error instanceof Error ? error.message : 'Failed to fetch default workspace';
        set(
          { workspacesLoading: false, workspacesError: message },
          false,
          'fetchDefaultWorkspace/rejected'
        );
      }
    },

    fetchWorkspace: async (workspaceId: string): Promise<Workspace> => {
      const gen = ++_workspaceRequestGen;
      set({ workspacesLoading: true, workspacesError: null }, false, 'fetchWorkspace/pending');

      try {
        const response = await permissionApi.getWorkspace(workspaceId);
        if (gen !== _workspaceRequestGen) return response.workspace;
        set(
          {
            currentWorkspace: response.workspace,
            workspacesLoading: false,
          },
          false,
          'fetchWorkspace/fulfilled'
        );
        return response.workspace;
      } catch (error) {
        if (gen !== _workspaceRequestGen) throw error;
        const message = error instanceof Error ? error.message : 'Failed to fetch workspace';
        set(
          { workspacesLoading: false, workspacesError: message },
          false,
          'fetchWorkspace/rejected'
        );
        throw error;
      }
    },

    setCurrentWorkspace: (workspace) => {
      set({ currentWorkspace: workspace }, false, 'setCurrentWorkspace');
    },
  };
}
