import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as React from 'react';

/**
 * PermissionList Component Tests
 *
 * Comprehensive tests for the permission list component including:
 * - Render permissions
 * - Role changes
 * - Remove permission
 */

// Types
interface Permission {
  id: string;
  userId: string | null;
  teamId: string | null;
  role: 'owner' | 'editor' | 'viewer';
  user?: {
    id: string;
    name: string;
    email: string;
    avatar?: string;
  };
  team?: {
    id: string;
    name: string;
  };
  createdAt: string;
}

interface PermissionListProps {
  permissions: Permission[];
  onRoleChange: (permissionId: string, newRole: 'editor' | 'viewer') => Promise<void>;
  onRemove: (permissionId: string) => Promise<void>;
  currentUserId: string;
  isLoading?: boolean;
  canManage: boolean;
}

// Mock PermissionList component
const PermissionList: React.FC<PermissionListProps> = ({
  permissions,
  onRoleChange,
  onRemove,
  currentUserId,
  isLoading = false,
  canManage,
}) => {
  if (isLoading) {
    return (
      <div data-testid="permission-list-loading">
        <div className="skeleton" data-testid="skeleton-1" />
        <div className="skeleton" data-testid="skeleton-2" />
        <div className="skeleton" data-testid="skeleton-3" />
      </div>
    );
  }

  if (permissions.length === 0) {
    return (
      <div data-testid="permission-list-empty">
        <p>No permissions yet. Add people to collaborate on this canvas.</p>
      </div>
    );
  }

  return (
    <ul data-testid="permission-list" role="list">
      {permissions.map((permission) => {
        const isOwner = permission.role === 'owner';
        const isCurrentUser = permission.userId === currentUserId;
        const canEdit = canManage && !isOwner;

        return (
          <li
            key={permission.id}
            data-testid={`permission-item-${permission.id}`}
            className="permission-item"
          >
            <div className="user-info">
              {permission.user?.avatar ? (
                <img
                  src={permission.user.avatar}
                  alt={permission.user.name}
                  className="avatar"
                  data-testid={`avatar-${permission.id}`}
                />
              ) : (
                <div className="avatar-placeholder" data-testid={`avatar-placeholder-${permission.id}`}>
                  {(permission.user?.name || permission.user?.email || 'U')[0].toUpperCase()}
                </div>
              )}

              <div className="user-details">
                <span className="name" data-testid={`name-${permission.id}`}>
                  {permission.user?.name || permission.team?.name || 'Unknown'}
                  {isCurrentUser && ' (you)'}
                </span>
                {permission.user?.email && (
                  <span className="email" data-testid={`email-${permission.id}`}>
                    {permission.user.email}
                  </span>
                )}
                {permission.teamId && (
                  <span className="team-indicator" data-testid={`team-indicator-${permission.id}`}>
                    Team
                  </span>
                )}
              </div>
            </div>

            <div className="actions">
              {canEdit ? (
                <select
                  value={permission.role}
                  onChange={(e) =>
                    onRoleChange(permission.id, e.target.value as 'editor' | 'viewer')
                  }
                  data-testid={`role-select-${permission.id}`}
                  aria-label={`Role for ${permission.user?.name || 'user'}`}
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
              ) : (
                <span
                  className="role-badge"
                  data-testid={`role-badge-${permission.id}`}
                  data-role={permission.role}
                >
                  {permission.role.charAt(0).toUpperCase() + permission.role.slice(1)}
                </span>
              )}

              {canEdit && (
                <button
                  onClick={() => onRemove(permission.id)}
                  className="remove-button"
                  data-testid={`remove-button-${permission.id}`}
                  aria-label={`Remove ${permission.user?.name || 'user'}`}
                >
                  Remove
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

describe('PermissionList', () => {
  const mockOnRoleChange = vi.fn();
  const mockOnRemove = vi.fn();

  const defaultProps: PermissionListProps = {
    permissions: [],
    onRoleChange: mockOnRoleChange,
    onRemove: mockOnRemove,
    currentUserId: 'current-user',
    isLoading: false,
    canManage: true,
  };

  const mockPermissions: Permission[] = [
    {
      id: 'perm-owner',
      userId: 'user-owner',
      teamId: null,
      role: 'owner',
      user: {
        id: 'user-owner',
        name: 'Owner User',
        email: 'owner@test.com',
        avatar: 'https://example.com/owner.jpg',
      },
      createdAt: new Date().toISOString(),
    },
    {
      id: 'perm-editor',
      userId: 'user-editor',
      teamId: null,
      role: 'editor',
      user: {
        id: 'user-editor',
        name: 'Editor User',
        email: 'editor@test.com',
      },
      createdAt: new Date().toISOString(),
    },
    {
      id: 'perm-viewer',
      userId: 'user-viewer',
      teamId: null,
      role: 'viewer',
      user: {
        id: 'user-viewer',
        name: 'Viewer User',
        email: 'viewer@test.com',
      },
      createdAt: new Date().toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Render permissions', () => {
    it('should render empty state when no permissions', () => {
      render(<PermissionList {...defaultProps} />);

      expect(screen.getByTestId('permission-list-empty')).toBeInTheDocument();
      expect(screen.getByText(/No permissions yet/)).toBeInTheDocument();
    });

    it('should render loading state', () => {
      render(<PermissionList {...defaultProps} isLoading={true} />);

      expect(screen.getByTestId('permission-list-loading')).toBeInTheDocument();
      expect(screen.getByTestId('skeleton-1')).toBeInTheDocument();
      expect(screen.getByTestId('skeleton-2')).toBeInTheDocument();
      expect(screen.getByTestId('skeleton-3')).toBeInTheDocument();
    });

    it('should render permission items', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByTestId('permission-list')).toBeInTheDocument();
      expect(screen.getAllByRole('listitem')).toHaveLength(3);
    });

    it('should render user name', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByText('Owner User')).toBeInTheDocument();
      expect(screen.getByText('Editor User')).toBeInTheDocument();
      expect(screen.getByText('Viewer User')).toBeInTheDocument();
    });

    it('should render user email', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByText('owner@test.com')).toBeInTheDocument();
      expect(screen.getByText('editor@test.com')).toBeInTheDocument();
    });

    it('should render avatar when available', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const avatar = screen.getByTestId('avatar-perm-owner');
      expect(avatar).toHaveAttribute('src', 'https://example.com/owner.jpg');
    });

    it('should render avatar placeholder when no avatar', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByTestId('avatar-placeholder-perm-editor')).toBeInTheDocument();
      expect(screen.getByTestId('avatar-placeholder-perm-editor')).toHaveTextContent('E');
    });

    it('should indicate current user', () => {
      const permissions = [
        {
          ...mockPermissions[1],
          userId: 'current-user',
        },
      ];

      render(<PermissionList {...defaultProps} permissions={permissions} />);

      expect(screen.getByText(/\(you\)/)).toBeInTheDocument();
    });

    it('should show team indicator for team permissions', () => {
      const teamPermission: Permission = {
        id: 'perm-team',
        userId: null,
        teamId: 'team-1',
        role: 'editor',
        team: {
          id: 'team-1',
          name: 'Design Team',
        },
        createdAt: new Date().toISOString(),
      };

      render(<PermissionList {...defaultProps} permissions={[teamPermission]} />);

      expect(screen.getByTestId('team-indicator-perm-team')).toBeInTheDocument();
      expect(screen.getByText('Team')).toBeInTheDocument();
    });

    it('should render role badge for owner', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const ownerBadge = screen.getByTestId('role-badge-perm-owner');
      expect(ownerBadge).toHaveTextContent('Owner');
      expect(ownerBadge).toHaveAttribute('data-role', 'owner');
    });

    it('should render role select for non-owner when canManage', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByTestId('role-select-perm-editor')).toBeInTheDocument();
      expect(screen.getByTestId('role-select-perm-viewer')).toBeInTheDocument();
    });

    it('should render role badge when canManage is false', () => {
      render(
        <PermissionList {...defaultProps} permissions={mockPermissions} canManage={false} />
      );

      expect(screen.getByTestId('role-badge-perm-editor')).toBeInTheDocument();
      expect(screen.getByTestId('role-badge-perm-viewer')).toBeInTheDocument();
    });

    it('should not render remove button for owner', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.queryByTestId('remove-button-perm-owner')).not.toBeInTheDocument();
    });

    it('should render remove button for non-owner when canManage', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByTestId('remove-button-perm-editor')).toBeInTheDocument();
      expect(screen.getByTestId('remove-button-perm-viewer')).toBeInTheDocument();
    });

    it('should not render remove button when canManage is false', () => {
      render(
        <PermissionList {...defaultProps} permissions={mockPermissions} canManage={false} />
      );

      expect(screen.queryByTestId('remove-button-perm-editor')).not.toBeInTheDocument();
    });
  });

  describe('Role changes', () => {
    it('should call onRoleChange when role is changed', async () => {
      mockOnRoleChange.mockResolvedValue(undefined);
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const select = screen.getByTestId('role-select-perm-editor');
      await userEvent.selectOptions(select, 'viewer');

      expect(mockOnRoleChange).toHaveBeenCalledWith('perm-editor', 'viewer');
    });

    it('should call onRoleChange when changing from viewer to editor', async () => {
      mockOnRoleChange.mockResolvedValue(undefined);
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const select = screen.getByTestId('role-select-perm-viewer');
      await userEvent.selectOptions(select, 'editor');

      expect(mockOnRoleChange).toHaveBeenCalledWith('perm-viewer', 'editor');
    });

    it('should have correct value selected in role dropdown', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const editorSelect = screen.getByTestId('role-select-perm-editor') as HTMLSelectElement;
      const viewerSelect = screen.getByTestId('role-select-perm-viewer') as HTMLSelectElement;

      expect(editorSelect.value).toBe('editor');
      expect(viewerSelect.value).toBe('viewer');
    });

    it('should have accessible label on role select', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const select = screen.getByTestId('role-select-perm-editor');
      expect(select).toHaveAttribute('aria-label', 'Role for Editor User');
    });
  });

  describe('Remove permission', () => {
    it('should call onRemove when remove button clicked', async () => {
      mockOnRemove.mockResolvedValue(undefined);
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      await userEvent.click(screen.getByTestId('remove-button-perm-editor'));

      expect(mockOnRemove).toHaveBeenCalledWith('perm-editor');
    });

    it('should have accessible label on remove button', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const removeButton = screen.getByTestId('remove-button-perm-editor');
      expect(removeButton).toHaveAttribute('aria-label', 'Remove Editor User');
    });

    it('should call onRemove for correct permission', async () => {
      mockOnRemove.mockResolvedValue(undefined);
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      // Remove viewer
      await userEvent.click(screen.getByTestId('remove-button-perm-viewer'));
      expect(mockOnRemove).toHaveBeenCalledWith('perm-viewer');

      vi.clearAllMocks();

      // Remove editor
      await userEvent.click(screen.getByTestId('remove-button-perm-editor'));
      expect(mockOnRemove).toHaveBeenCalledWith('perm-editor');
    });
  });

  describe('Edge cases', () => {
    it('should handle permission without user name', () => {
      const permissionWithoutName: Permission = {
        id: 'perm-no-name',
        userId: 'user-no-name',
        teamId: null,
        role: 'viewer',
        user: {
          id: 'user-no-name',
          name: '',
          email: 'noname@test.com',
        },
        createdAt: new Date().toISOString(),
      };

      render(<PermissionList {...defaultProps} permissions={[permissionWithoutName]} />);

      // Avatar placeholder should use email first letter
      expect(screen.getByTestId('avatar-placeholder-perm-no-name')).toHaveTextContent('N');
    });

    it('should handle permission without user object', () => {
      const permissionWithoutUser: Permission = {
        id: 'perm-no-user',
        userId: 'user-unknown',
        teamId: null,
        role: 'viewer',
        createdAt: new Date().toISOString(),
      };

      render(<PermissionList {...defaultProps} permissions={[permissionWithoutUser]} />);

      expect(screen.getByText('Unknown')).toBeInTheDocument();
    });

    it('should render team name for team permission', () => {
      const teamPermission: Permission = {
        id: 'perm-team',
        userId: null,
        teamId: 'team-1',
        role: 'editor',
        team: {
          id: 'team-1',
          name: 'Design Team',
        },
        createdAt: new Date().toISOString(),
      };

      render(<PermissionList {...defaultProps} permissions={[teamPermission]} />);

      expect(screen.getByText('Design Team')).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have role="list" on permission list', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      expect(screen.getByRole('list')).toBeInTheDocument();
    });

    it('should have proper alt text on avatars', () => {
      render(<PermissionList {...defaultProps} permissions={mockPermissions} />);

      const avatar = screen.getByTestId('avatar-perm-owner');
      expect(avatar).toHaveAttribute('alt', 'Owner User');
    });
  });
});
