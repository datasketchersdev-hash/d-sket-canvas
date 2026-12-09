/**
 * Workspace Seed
 *
 * Creates demo workspaces with sample data for testing.
 * Includes multiple workspaces for permission testing scenarios.
 */

import { EntityManager } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { BaseSeed, SeedLogger, SeedOptions } from './base-seed';
import {
  User,
  Workspace,
  WorkspaceSettings,
  WorkspaceMember,
  WorkspaceMemberRole,
} from '../../entities';
import { getAdminUser, getTestUserByRole } from './user.seed';

/**
 * Workspace Seed Class
 */
export class WorkspaceSeed extends BaseSeed {
  readonly name = 'WorkspaceSeed';
  readonly dependencies = ['UserSeed'];

  private createdWorkspaceIds: string[] = [];
  private createdMemberIds: string[] = [];

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    super(logger, options);
  }

  /**
   * Check if workspaces already exist
   */
  async shouldSkip(manager: EntityManager): Promise<boolean> {
    const count = await manager.count(Workspace);
    return count > 0;
  }

  /**
   * Run the workspace seed
   */
  async run(manager: EntityManager): Promise<number> {
    let recordCount = 0;

    // Get admin user
    const admin = await getAdminUser(manager);
    if (!admin) {
      throw new NotFoundException('Admin user not found. Run UserSeed first.');
    }

    // Create admin's default workspace
    const _adminWorkspace = await this.createAdminWorkspace(manager, admin);
    recordCount++;

    // Create demo workspace with full features
    const demoWorkspace = await this.createDemoWorkspace(manager, admin);
    recordCount++;

    // Create workspaces for permission testing
    const permissionWorkspaces = await this.createPermissionTestWorkspaces(manager);
    recordCount += permissionWorkspaces.length;

    // Create workspace members
    const members = await this.createWorkspaceMembers(manager, demoWorkspace);
    recordCount += members.length;

    return recordCount;
  }

  /**
   * Create admin's default workspace
   */
  private async createAdminWorkspace(manager: EntityManager, admin: User): Promise<Workspace> {
    this.verbose('Creating admin default workspace');

    const settings: WorkspaceSettings = {
      defaultCanvasSettings: {
        gridEnabled: true,
        gridSize: 20,
        snapToGrid: false,
        showMinimap: true,
        theme: 'auto',
      },
      features: {
        publicSharing: true,
        aiGeneration: true,
        collaboration: true,
      },
    };

    const workspace = manager.create(Workspace, {
      name: 'Admin Workspace',
      slug: 'admin-workspace',
      description: 'Default workspace for admin user',
      ownerId: admin.id,
      settings,
      isDefault: true,
    });

    const saved = await manager.save(workspace);
    this.createdWorkspaceIds.push(saved.id);

    // Add admin as owner member
    const member = manager.create(WorkspaceMember, {
      workspaceId: saved.id,
      userId: admin.id,
      role: WorkspaceMemberRole.OWNER,
    });
    await manager.save(member);
    this.createdMemberIds.push(member.id);

    return saved;
  }

  /**
   * Create demo workspace with sample data
   */
  private async createDemoWorkspace(manager: EntityManager, owner: User): Promise<Workspace> {
    this.verbose('Creating demo workspace');

    const settings: WorkspaceSettings = {
      defaultCanvasSettings: {
        gridEnabled: true,
        gridSize: 20,
        snapToGrid: true,
        showMinimap: true,
        theme: 'light',
      },
      branding: {
        logoUrl: 'https://example.com/logo.png',
        primaryColor: '#4F46E5',
      },
      features: {
        publicSharing: true,
        aiGeneration: true,
        collaboration: true,
      },
    };

    const workspace = manager.create(Workspace, {
      name: 'Demo Workspace',
      slug: 'demo-workspace',
      description: 'A demo workspace showcasing all features',
      ownerId: owner.id,
      settings,
      logoUrl: 'https://example.com/logo.png',
      isDefault: false,
    });

    const saved = await manager.save(workspace);
    this.createdWorkspaceIds.push(saved.id);

    return saved;
  }

  /**
   * Create workspaces for permission testing
   */
  private async createPermissionTestWorkspaces(manager: EntityManager): Promise<Workspace[]> {
    this.verbose('Creating permission test workspaces');

    const workspaces: Workspace[] = [];

    // Get test users
    const ownerUser = await getTestUserByRole(manager, 'owner');
    const editorUser = await getTestUserByRole(manager, 'editor');
    const viewerUser = await getTestUserByRole(manager, 'viewer');

    if (!ownerUser || !editorUser || !viewerUser) {
      this.logger.warn('Some test users not found, skipping permission workspaces');
      return workspaces;
    }

    // Public workspace
    const publicWorkspace = manager.create(Workspace, {
      name: 'Public Workspace',
      slug: 'public-workspace',
      description: 'A workspace with public sharing enabled',
      ownerId: ownerUser.id,
      settings: {
        features: {
          publicSharing: true,
          aiGeneration: true,
          collaboration: true,
        },
      },
    });
    const savedPublic = await manager.save(publicWorkspace);
    workspaces.push(savedPublic);
    this.createdWorkspaceIds.push(savedPublic.id);

    // Private workspace (no sharing)
    const privateWorkspace = manager.create(Workspace, {
      name: 'Private Workspace',
      slug: 'private-workspace',
      description: 'A private workspace with restricted features',
      ownerId: ownerUser.id,
      settings: {
        features: {
          publicSharing: false,
          aiGeneration: false,
          collaboration: false,
        },
      },
    });
    const savedPrivate = await manager.save(privateWorkspace);
    workspaces.push(savedPrivate);
    this.createdWorkspaceIds.push(savedPrivate.id);

    // Collaboration workspace
    const collabWorkspace = manager.create(Workspace, {
      name: 'Collaboration Workspace',
      slug: 'collab-workspace',
      description: 'A workspace for testing collaboration features',
      ownerId: ownerUser.id,
      settings: {
        features: {
          publicSharing: true,
          aiGeneration: true,
          collaboration: true,
        },
      },
    });
    const savedCollab = await manager.save(collabWorkspace);
    workspaces.push(savedCollab);
    this.createdWorkspaceIds.push(savedCollab.id);

    // Add members to collaboration workspace
    const roles: { userId: string; role: WorkspaceMemberRole }[] = [
      { userId: ownerUser.id, role: WorkspaceMemberRole.OWNER },
      { userId: editorUser.id, role: WorkspaceMemberRole.MEMBER },
      { userId: viewerUser.id, role: WorkspaceMemberRole.GUEST },
    ];

    for (const { userId, role } of roles) {
      const member = manager.create(WorkspaceMember, {
        workspaceId: savedCollab.id,
        userId,
        role,
      });
      await manager.save(member);
      this.createdMemberIds.push(member.id);
    }

    return workspaces;
  }

  /**
   * Create workspace members for demo workspace
   */
  private async createWorkspaceMembers(
    manager: EntityManager,
    workspace: Workspace,
  ): Promise<WorkspaceMember[]> {
    this.verbose('Creating workspace members');

    const members: WorkspaceMember[] = [];

    // Get test users
    const admin = await getAdminUser(manager);
    const ownerUser = await getTestUserByRole(manager, 'owner');
    const editorUser = await getTestUserByRole(manager, 'editor');
    const viewerUser = await getTestUserByRole(manager, 'viewer');

    if (!admin) return members;

    // Add admin as owner
    const ownerMember = manager.create(WorkspaceMember, {
      workspaceId: workspace.id,
      userId: admin.id,
      role: WorkspaceMemberRole.OWNER,
    });
    const savedOwner = await manager.save(ownerMember);
    members.push(savedOwner);
    this.createdMemberIds.push(savedOwner.id);

    // Add other users if available
    if (ownerUser) {
      const member = manager.create(WorkspaceMember, {
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceMemberRole.ADMIN,
        invitedBy: admin.id,
      });
      const saved = await manager.save(member);
      members.push(saved);
      this.createdMemberIds.push(saved.id);
    }

    if (editorUser) {
      const member = manager.create(WorkspaceMember, {
        workspaceId: workspace.id,
        userId: editorUser.id,
        role: WorkspaceMemberRole.MEMBER,
        invitedBy: admin.id,
      });
      const saved = await manager.save(member);
      members.push(saved);
      this.createdMemberIds.push(saved.id);
    }

    if (viewerUser) {
      const member = manager.create(WorkspaceMember, {
        workspaceId: workspace.id,
        userId: viewerUser.id,
        role: WorkspaceMemberRole.GUEST,
        invitedBy: admin.id,
      });
      const saved = await manager.save(member);
      members.push(saved);
      this.createdMemberIds.push(saved.id);
    }

    return members;
  }

  /**
   * Clean up created data
   */
  async cleanup(manager: EntityManager): Promise<void> {
    if (this.createdMemberIds.length > 0) {
      await manager.delete(WorkspaceMember, this.createdMemberIds);
      this.createdMemberIds = [];
    }
    if (this.createdWorkspaceIds.length > 0) {
      await manager.delete(Workspace, this.createdWorkspaceIds);
      this.createdWorkspaceIds = [];
    }
  }

  /**
   * Get created workspace IDs
   */
  getCreatedWorkspaceIds(): string[] {
    return [...this.createdWorkspaceIds];
  }
}

/**
 * Get demo workspace
 */
export async function getDemoWorkspace(manager: EntityManager): Promise<Workspace | null> {
  return manager.findOne(Workspace, {
    where: { slug: 'demo-workspace' },
  });
}

/**
 * Get workspace by slug
 */
export async function getWorkspaceBySlug(
  manager: EntityManager,
  slug: string,
): Promise<Workspace | null> {
  return manager.findOne(Workspace, {
    where: { slug },
  });
}

export default WorkspaceSeed;
