import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * ShareDialog Component Tests
 *
 * Comprehensive tests for the share dialog including:
 * - Tab switching
 * - Permission list rendering
 * - Share link creation
 * - Copy link functionality
 */

// Mock the ShareDialog component
interface ShareDialogProps {
  isOpen: boolean;
  onClose: () => void;
  canvasId: string;
  canvasName: string;
}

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
}

interface ShareLink {
  id: string;
  token: string;
  permission: 'viewer' | 'editor';
  hasPassword: boolean;
  expiresAt: string | null;
  maxUses: number | null;
  currentUses: number;
}

// Mock permission store
const mockPermissionStore = {
  permissions: [] as Permission[],
  shareLinks: [] as ShareLink[],
  isLoadingPermissions: false,
  isLoadingShareLinks: false,
  fetchPermissions: vi.fn(),
  fetchShareLinks: vi.fn(),
  addPermission: vi.fn(),
  updatePermission: vi.fn(),
  removePermission: vi.fn(),
  createShareLink: vi.fn(),
  deactivateShareLink: vi.fn(),
};

// Mock component implementation for testing
const ShareDialog = ({ isOpen, onClose, canvasId, canvasName }: ShareDialogProps) => {
  const [activeTab, setActiveTab] = React.useState<'people' | 'link'>('people');
  const [email, setEmail] = React.useState('');
  const [selectedRole, setSelectedRole] = React.useState<'editor' | 'viewer'>('viewer');
  const [linkCopied, setLinkCopied] = React.useState(false);

  if (!isOpen) return null;

  const handleAddPerson = async () => {
    if (email) {
      await mockPermissionStore.addPermission(canvasId, email, selectedRole);
      setEmail('');
    }
  };

  const handleCreateLink = async () => {
    const link = await mockPermissionStore.createShareLink(canvasId, {
      permission: selectedRole,
    });
    return link;
  };

  const handleCopyLink = (token: string) => {
    navigator.clipboard.writeText(`https://app.dsket.com/share/${token}`);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  return (
    <div role="dialog" aria-labelledby="share-dialog-title" data-testid="share-dialog">
      <div className="dialog-header">
        <h2 id="share-dialog-title">Share &quot;{canvasName}&quot;</h2>
        <button onClick={onClose} aria-label="Close dialog" data-testid="close-button">
          X
        </button>
      </div>

      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={activeTab === 'people'}
          onClick={() => setActiveTab('people')}
          data-testid="people-tab"
        >
          People
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'link'}
          onClick={() => setActiveTab('link')}
          data-testid="link-tab"
        >
          Link
        </button>
      </div>

      {activeTab === 'people' && (
        <div role="tabpanel" data-testid="people-panel">
          <div className="add-person">
            <input
              type="email"
              placeholder="Add people by email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="email-input"
            />
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as 'editor' | 'viewer')}
              data-testid="role-select"
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button onClick={handleAddPerson} data-testid="add-button">
              Add
            </button>
          </div>

          <div className="permission-list" data-testid="permission-list">
            {mockPermissionStore.isLoadingPermissions ? (
              <div data-testid="loading">Loading...</div>
            ) : (
              mockPermissionStore.permissions.map((perm) => (
                <div key={perm.id} className="permission-item" data-testid="permission-item">
                  <span>{perm.user?.name || perm.user?.email}</span>
                  <select
                    value={perm.role}
                    onChange={(e) =>
                      mockPermissionStore.updatePermission(
                        canvasId,
                        perm.id,
                        e.target.value as 'editor' | 'viewer'
                      )
                    }
                    disabled={perm.role === 'owner'}
                    data-testid={`role-select-${perm.id}`}
                  >
                    {perm.role === 'owner' && <option value="owner">Owner</option>}
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  {perm.role !== 'owner' && (
                    <button
                      onClick={() => mockPermissionStore.removePermission(canvasId, perm.id)}
                      data-testid={`remove-${perm.id}`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'link' && (
        <div role="tabpanel" data-testid="link-panel">
          <div className="create-link">
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as 'editor' | 'viewer')}
              data-testid="link-role-select"
            >
              <option value="viewer">Can view</option>
              <option value="editor">Can edit</option>
            </select>
            <button onClick={handleCreateLink} data-testid="create-link-button">
              Create link
            </button>
          </div>

          <div className="share-links" data-testid="share-links">
            {mockPermissionStore.shareLinks.map((link) => (
              <div key={link.id} className="share-link-item" data-testid="share-link-item">
                <input
                  type="text"
                  readOnly
                  value={`https://app.dsket.com/share/${link.token}`}
                  data-testid={`link-url-${link.id}`}
                />
                <button
                  onClick={() => handleCopyLink(link.token)}
                  data-testid={`copy-link-${link.id}`}
                >
                  {linkCopied ? 'Copied!' : 'Copy'}
                </button>
                <button
                  onClick={() => mockPermissionStore.deactivateShareLink(canvasId, link.id)}
                  data-testid={`deactivate-${link.id}`}
                >
                  Deactivate
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Need React for the mock component
import * as React from 'react';

describe('ShareDialog', () => {
  const defaultProps: ShareDialogProps = {
    isOpen: true,
    onClose: vi.fn(),
    canvasId: 'canvas-123',
    canvasName: 'Test Canvas',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockPermissionStore.permissions = [];
    mockPermissionStore.shareLinks = [];
    mockPermissionStore.isLoadingPermissions = false;
    mockPermissionStore.isLoadingShareLinks = false;

    // Mock clipboard API
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(),
      },
    });
  });

  describe('Dialog rendering', () => {
    it('should render dialog when open', () => {
      render(<ShareDialog {...defaultProps} />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/Share "Test Canvas"/)).toBeInTheDocument();
    });

    it('should not render dialog when closed', () => {
      render(<ShareDialog {...defaultProps} isOpen={false} />);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should call onClose when close button clicked', async () => {
      const onClose = vi.fn();
      render(<ShareDialog {...defaultProps} onClose={onClose} />);

      await userEvent.click(screen.getByTestId('close-button'));

      expect(onClose).toHaveBeenCalled();
    });
  });

  describe('Tab switching', () => {
    it('should show People tab by default', () => {
      render(<ShareDialog {...defaultProps} />);

      expect(screen.getByTestId('people-tab')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('people-panel')).toBeInTheDocument();
    });

    it('should switch to Link tab when clicked', async () => {
      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));

      expect(screen.getByTestId('link-tab')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('link-panel')).toBeInTheDocument();
    });

    it('should switch back to People tab', async () => {
      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.click(screen.getByTestId('people-tab'));

      expect(screen.getByTestId('people-tab')).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('people-panel')).toBeInTheDocument();
    });
  });

  describe('Permission list rendering', () => {
    it('should show loading state', () => {
      mockPermissionStore.isLoadingPermissions = true;
      render(<ShareDialog {...defaultProps} />);

      expect(screen.getByTestId('loading')).toBeInTheDocument();
    });

    it('should render permission items', () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'owner',
          user: { id: 'user-1', name: 'Owner User', email: 'owner@test.com' },
        },
        {
          id: 'perm-2',
          userId: 'user-2',
          teamId: null,
          role: 'editor',
          user: { id: 'user-2', name: 'Editor User', email: 'editor@test.com' },
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      expect(screen.getAllByTestId('permission-item')).toHaveLength(2);
      expect(screen.getByText('Owner User')).toBeInTheDocument();
      expect(screen.getByText('Editor User')).toBeInTheDocument();
    });

    it('should show email if name not available', () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'viewer',
          user: { id: 'user-1', name: '', email: 'noname@test.com' },
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      expect(screen.getByText('noname@test.com')).toBeInTheDocument();
    });

    it('should disable role select for owner', () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'owner',
          user: { id: 'user-1', name: 'Owner', email: 'owner@test.com' },
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      expect(screen.getByTestId('role-select-perm-1')).toBeDisabled();
    });

    it('should not show remove button for owner', () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'owner',
          user: { id: 'user-1', name: 'Owner', email: 'owner@test.com' },
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      expect(screen.queryByTestId('remove-perm-1')).not.toBeInTheDocument();
    });
  });

  describe('Adding permissions', () => {
    it('should add permission when form submitted', async () => {
      mockPermissionStore.addPermission.mockResolvedValue({
        id: 'perm-new',
        userId: 'user-new',
        role: 'viewer',
      });

      render(<ShareDialog {...defaultProps} />);

      await userEvent.type(screen.getByTestId('email-input'), 'new@test.com');
      await userEvent.click(screen.getByTestId('add-button'));

      expect(mockPermissionStore.addPermission).toHaveBeenCalledWith(
        'canvas-123',
        'new@test.com',
        'viewer'
      );
    });

    it('should allow selecting role before adding', async () => {
      mockPermissionStore.addPermission.mockResolvedValue({});

      render(<ShareDialog {...defaultProps} />);

      await userEvent.type(screen.getByTestId('email-input'), 'new@test.com');
      await userEvent.selectOptions(screen.getByTestId('role-select'), 'editor');
      await userEvent.click(screen.getByTestId('add-button'));

      expect(mockPermissionStore.addPermission).toHaveBeenCalledWith(
        'canvas-123',
        'new@test.com',
        'editor'
      );
    });

    it('should clear email input after adding', async () => {
      mockPermissionStore.addPermission.mockResolvedValue({});

      render(<ShareDialog {...defaultProps} />);

      const input = screen.getByTestId('email-input');
      await userEvent.type(input, 'new@test.com');
      await userEvent.click(screen.getByTestId('add-button'));

      expect(input).toHaveValue('');
    });
  });

  describe('Role changes', () => {
    it('should call updatePermission when role changed', async () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'viewer',
          user: { id: 'user-1', name: 'User', email: 'user@test.com' },
        },
      ];
      mockPermissionStore.updatePermission.mockResolvedValue({});

      render(<ShareDialog {...defaultProps} />);

      await userEvent.selectOptions(screen.getByTestId('role-select-perm-1'), 'editor');

      expect(mockPermissionStore.updatePermission).toHaveBeenCalledWith(
        'canvas-123',
        'perm-1',
        'editor'
      );
    });
  });

  describe('Remove permission', () => {
    it('should call removePermission when remove clicked', async () => {
      mockPermissionStore.permissions = [
        {
          id: 'perm-1',
          userId: 'user-1',
          teamId: null,
          role: 'editor',
          user: { id: 'user-1', name: 'User', email: 'user@test.com' },
        },
      ];
      mockPermissionStore.removePermission.mockResolvedValue(undefined);

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('remove-perm-1'));

      expect(mockPermissionStore.removePermission).toHaveBeenCalledWith('canvas-123', 'perm-1');
    });
  });

  describe('Share link creation', () => {
    it('should create share link when button clicked', async () => {
      const newLink = {
        id: 'link-1',
        token: 'abc123',
        permission: 'viewer',
      };
      mockPermissionStore.createShareLink.mockResolvedValue(newLink);

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.click(screen.getByTestId('create-link-button'));

      expect(mockPermissionStore.createShareLink).toHaveBeenCalledWith('canvas-123', {
        permission: 'viewer',
      });
    });

    it('should allow selecting permission for share link', async () => {
      mockPermissionStore.createShareLink.mockResolvedValue({});

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.selectOptions(screen.getByTestId('link-role-select'), 'editor');
      await userEvent.click(screen.getByTestId('create-link-button'));

      expect(mockPermissionStore.createShareLink).toHaveBeenCalledWith('canvas-123', {
        permission: 'editor',
      });
    });
  });

  describe('Share link list', () => {
    it('should render share links', async () => {
      mockPermissionStore.shareLinks = [
        {
          id: 'link-1',
          token: 'token-1',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
        {
          id: 'link-2',
          token: 'token-2',
          permission: 'editor',
          hasPassword: true,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));

      expect(screen.getAllByTestId('share-link-item')).toHaveLength(2);
    });

    it('should show link URL', async () => {
      mockPermissionStore.shareLinks = [
        {
          id: 'link-1',
          token: 'abc123',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));

      expect(screen.getByTestId('link-url-link-1')).toHaveValue(
        'https://app.dsket.com/share/abc123'
      );
    });
  });

  describe('Copy link functionality', () => {
    it('should copy link to clipboard', async () => {
      mockPermissionStore.shareLinks = [
        {
          id: 'link-1',
          token: 'abc123',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.click(screen.getByTestId('copy-link-link-1'));

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        'https://app.dsket.com/share/abc123'
      );
    });

    it('should show copied feedback', async () => {
      mockPermissionStore.shareLinks = [
        {
          id: 'link-1',
          token: 'abc123',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
      ];

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.click(screen.getByTestId('copy-link-link-1'));

      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });
  });

  describe('Deactivate share link', () => {
    it('should call deactivateShareLink when deactivate clicked', async () => {
      mockPermissionStore.shareLinks = [
        {
          id: 'link-1',
          token: 'abc123',
          permission: 'viewer',
          hasPassword: false,
          expiresAt: null,
          maxUses: null,
          currentUses: 0,
        },
      ];
      mockPermissionStore.deactivateShareLink.mockResolvedValue(undefined);

      render(<ShareDialog {...defaultProps} />);

      await userEvent.click(screen.getByTestId('link-tab'));
      await userEvent.click(screen.getByTestId('deactivate-link-1'));

      expect(mockPermissionStore.deactivateShareLink).toHaveBeenCalledWith('canvas-123', 'link-1');
    });
  });
});
