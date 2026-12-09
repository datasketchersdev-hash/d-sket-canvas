/**
 * Canvas Permission 슬라이스 — 캔버스 접근 권한 조회/부여/수정/취소
 */

import { permissionApi } from '@/lib/api/permission';
import type {
  CanvasPermission,
  GrantCanvasPermissionDto,
  UpdateCanvasPermissionDto,
} from '@/types/permission';
import type { CanvasPermissionActions, SliceSet, SliceGet } from './types';

export function createCanvasPermissionSlice(set: SliceSet, _get: SliceGet): CanvasPermissionActions {
  return {
    fetchCanvasPermissions: async (canvasId: string) => {
      set(
        { permissionsLoading: true, permissionsError: null },
        false,
        'fetchCanvasPermissions/pending'
      );

      try {
        const response = await permissionApi.getCanvasPermissions(canvasId);
        // BUG-SHARE-001: response.permissions가 undefined인 경우 빈 배열로 방어
        set(
          { canvasPermissions: response.permissions ?? [], permissionsLoading: false },
          false,
          'fetchCanvasPermissions/fulfilled'
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to fetch canvas permissions';
        set(
          { permissionsLoading: false, permissionsError: message },
          false,
          'fetchCanvasPermissions/rejected'
        );
      }
    },

    grantCanvasPermission: async (
      canvasId: string,
      data: GrantCanvasPermissionDto
    ): Promise<CanvasPermission> => {
      try {
        const response = await permissionApi.grantCanvasPermission(canvasId, data);
        set(
          (state) => ({
            canvasPermissions: [...state.canvasPermissions, response.permission],
          }),
          false,
          'grantCanvasPermission/fulfilled'
        );
        return response.permission;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to grant canvas permission';
        set({ permissionsError: message }, false, 'grantCanvasPermission/rejected');
        throw error;
      }
    },

    updateCanvasPermission: async (
      canvasId: string,
      permissionId: string,
      data: UpdateCanvasPermissionDto
    ): Promise<CanvasPermission> => {
      try {
        const response = await permissionApi.updateCanvasPermission(
          canvasId,
          permissionId,
          data
        );
        set(
          (state) => ({
            canvasPermissions: state.canvasPermissions.map((p) =>
              p.id === permissionId ? response.permission : p
            ),
          }),
          false,
          'updateCanvasPermission/fulfilled'
        );
        return response.permission;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to update canvas permission';
        set({ permissionsError: message }, false, 'updateCanvasPermission/rejected');
        throw error;
      }
    },

    revokeCanvasPermission: async (canvasId: string, permissionId: string) => {
      try {
        await permissionApi.revokeCanvasPermission(canvasId, permissionId);
        set(
          (state) => ({
            canvasPermissions: state.canvasPermissions.filter((p) => p.id !== permissionId),
          }),
          false,
          'revokeCanvasPermission/fulfilled'
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to revoke canvas permission';
        set({ permissionsError: message }, false, 'revokeCanvasPermission/rejected');
        throw error;
      }
    },
  };
}
