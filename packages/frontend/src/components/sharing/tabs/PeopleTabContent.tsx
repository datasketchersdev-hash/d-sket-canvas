/**
 * PeopleTabContent — ShareDialog People 탭
 * ShareDialog에서 추출 (#1038)
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import PermissionList from '../PermissionList';
import InvitePeopleInput from '../InvitePeopleInput';
import type { CanvasPermission, CanvasRole } from '@/types/permission';

interface PeopleTabContentProps {
  canManagePermissions: boolean;
  userPermissions: CanvasPermission[];
  permissionsLoading: boolean;
  onInvite: (email: string, role: CanvasRole) => Promise<void>;
  onRoleChange?: (permissionId: string, role: CanvasRole) => Promise<void>;
  onRemove?: (permissionId: string) => Promise<void>;
}

export const PeopleTabContent = memo(function PeopleTabContent({
  canManagePermissions,
  userPermissions,
  permissionsLoading,
  onInvite,
  onRoleChange,
  onRemove,
}: PeopleTabContentProps) {
  const { t: tCanvas } = useTranslation('canvas');

  return (
    <>
      {canManagePermissions && (
        <div className="mb-6">
          <InvitePeopleInput onInvite={onInvite} />
        </div>
      )}
      <PermissionList
        permissions={userPermissions}
        onRoleChange={canManagePermissions ? onRoleChange : undefined}
        onRemove={canManagePermissions ? onRemove : undefined}
        isLoading={permissionsLoading}
        emptyMessage={tCanvas('share.noPermissions')}
      />
    </>
  );
});
