/**
 * TeamsTabContent — ShareDialog Teams 탭
 * ShareDialog에서 추출 (#1038)
 * 권한 로직(PermissionList + canManagePermissions 가드)은 PeopleTabContent와 동일 패턴이나
 * 팀 전용 selector(TeamSelector)를 추가로 렌더링.
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import PermissionList from '../PermissionList';
import TeamSelector from '../TeamSelector';
import type { CanvasPermission, CanvasRole, Team } from '@/types/permission';

interface TeamsTabContentProps {
  canManagePermissions: boolean;
  teamPermissions: CanvasPermission[];
  teamsWithoutAccess: Team[];
  permissionsLoading: boolean;
  onGrantTeamAccess: (teamId: string, role: CanvasRole) => Promise<void>;
  onRoleChange?: (permissionId: string, role: CanvasRole) => Promise<void>;
  onRemove?: (permissionId: string) => Promise<void>;
}

export const TeamsTabContent = memo(function TeamsTabContent({
  canManagePermissions,
  teamPermissions,
  teamsWithoutAccess,
  permissionsLoading,
  onGrantTeamAccess,
  onRoleChange,
  onRemove,
}: TeamsTabContentProps) {
  const { t: tCanvas } = useTranslation('canvas');

  return (
    <>
      {canManagePermissions && teamsWithoutAccess.length > 0 && (
        <div className="mb-6">
          <TeamSelector teams={teamsWithoutAccess} onSelect={onGrantTeamAccess} />
        </div>
      )}
      <PermissionList
        permissions={teamPermissions}
        onRoleChange={canManagePermissions ? onRoleChange : undefined}
        onRemove={canManagePermissions ? onRemove : undefined}
        isLoading={permissionsLoading}
        emptyMessage={tCanvas('share.noTeamPermissions')}
      />
    </>
  );
});
