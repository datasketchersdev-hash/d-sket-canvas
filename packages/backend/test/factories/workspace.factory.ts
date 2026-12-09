/**
 * Workspace Factory
 *
 * Factory functions for creating Workspace and WorkspaceMember entities in tests.
 */

import { v4 as uuidv4 } from 'uuid';
import {
  Workspace,
  WorkspaceSettings,
  WorkspaceMember,
  WorkspaceMemberRole,
  User,
} from '../../src/entities';
import { createUser } from './user.factory';

/**
 * Generate a unique slug
 */
const generateSlug = (name: string): string => {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${base}-${Math.random().toString(36).substring(2, 8)}`;
};

/**
 * Default workspace settings
 */
const defaultSettings: WorkspaceSettings = {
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

/**
 * Create a basic workspace entity
 */
export const createWorkspace = (overrides?: Partial<Workspace>): Workspace => {
  const workspace = new Workspace();
  const name = overrides?.name ?? `Test Workspace ${Date.now()}`;

  workspace.id = overrides?.id ?? uuidv4();
  workspace.name = name;
  workspace.slug = overrides?.slug ?? generateSlug(name);
  workspace.description = overrides?.description ?? 'Test workspace description';
  workspace.ownerId = overrides?.ownerId ?? uuidv4();
  workspace.logoUrl = overrides?.logoUrl ?? null;
  workspace.iconUrl = overrides?.iconUrl ?? null;
  workspace.settings = overrides?.settings ?? { ...defaultSettings };
  workspace.isDefault = overrides?.isDefault ?? false;
  workspace.createdAt = overrides?.createdAt ?? new Date();
  workspace.updatedAt = overrides?.updatedAt ?? new Date();
  workspace.deletedAt = overrides?.deletedAt ?? null;

  return workspace;
};

/**
 * Create a workspace with an owner
 */
export const createWorkspaceWithOwner = (
  owner?: User,
  overrides?: Partial<Workspace>,
): { workspace: Workspace; owner: User } => {
  const workspaceOwner = owner ?? createUser();
  const workspace = createWorkspace({
    ownerId: workspaceOwner.id,
    ...overrides,
  });

  return { workspace, owner: workspaceOwner };
};

/**
 * Create a default workspace (marked as isDefault)
 */
export const createDefaultWorkspace = (
  ownerId: string,
  overrides?: Partial<Workspace>,
): Workspace => {
  return createWorkspace({
    ownerId,
    name: 'My Workspace',
    isDefault: true,
    ...overrides,
  });
};

/**
 * Create a workspace with custom settings
 */
export const createWorkspaceWithSettings = (
  settings: Partial<WorkspaceSettings>,
  overrides?: Partial<Workspace>,
): Workspace => {
  return createWorkspace({
    settings: {
      ...defaultSettings,
      ...settings,
    },
    ...overrides,
  });
};

/**
 * Create a workspace with branding
 */
export const createBrandedWorkspace = (
  branding: NonNullable<WorkspaceSettings['branding']>,
  overrides?: Partial<Workspace>,
): Workspace => {
  return createWorkspace({
    settings: {
      ...defaultSettings,
      branding,
    },
    logoUrl: branding.logoUrl ?? null,
    ...overrides,
  });
};

/**
 * Create a workspace with limited features
 */
export const createLimitedWorkspace = (overrides?: Partial<Workspace>): Workspace => {
  return createWorkspace({
    settings: {
      ...defaultSettings,
      features: {
        publicSharing: false,
        aiGeneration: false,
        collaboration: false,
      },
    },
    ...overrides,
  });
};

/**
 * Create multiple workspaces
 */
export const createWorkspaces = (
  count: number,
  ownerId?: string,
  overrides?: Partial<Workspace>,
): Workspace[] => {
  const owner = ownerId ?? uuidv4();
  return Array.from({ length: count }, (_, index) =>
    createWorkspace({
      ownerId: owner,
      name: `Workspace ${index + 1}`,
      ...overrides,
    }),
  );
};

/**
 * Create a workspace member entity
 */
export const createWorkspaceMember = (overrides?: Partial<WorkspaceMember>): WorkspaceMember => {
  const member = new WorkspaceMember();

  member.id = overrides?.id ?? uuidv4();
  member.workspaceId = overrides?.workspaceId ?? uuidv4();
  member.userId = overrides?.userId ?? uuidv4();
  member.role = overrides?.role ?? WorkspaceMemberRole.MEMBER;
  member.joinedAt = overrides?.joinedAt ?? new Date();
  member.invitedBy = overrides?.invitedBy ?? null;

  return member;
};

/**
 * Create a workspace owner member
 */
export const createWorkspaceOwnerMember = (
  workspaceId: string,
  userId: string,
  overrides?: Partial<WorkspaceMember>,
): WorkspaceMember => {
  return createWorkspaceMember({
    workspaceId,
    userId,
    role: WorkspaceMemberRole.OWNER,
    ...overrides,
  });
};

/**
 * Create a workspace admin member
 */
export const createWorkspaceAdminMember = (
  workspaceId: string,
  userId: string,
  overrides?: Partial<WorkspaceMember>,
): WorkspaceMember => {
  return createWorkspaceMember({
    workspaceId,
    userId,
    role: WorkspaceMemberRole.ADMIN,
    ...overrides,
  });
};

/**
 * Create a workspace guest member
 */
export const createWorkspaceGuestMember = (
  workspaceId: string,
  userId: string,
  overrides?: Partial<WorkspaceMember>,
): WorkspaceMember => {
  return createWorkspaceMember({
    workspaceId,
    userId,
    role: WorkspaceMemberRole.GUEST,
    ...overrides,
  });
};

/**
 * Create multiple workspace members
 */
export const createWorkspaceMembers = (
  workspaceId: string,
  userIds: string[],
  role?: WorkspaceMemberRole,
): WorkspaceMember[] => {
  return userIds.map(userId =>
    createWorkspaceMember({
      workspaceId,
      userId,
      role: role ?? WorkspaceMemberRole.MEMBER,
    }),
  );
};

/**
 * Create a workspace with members
 */
export const createWorkspaceWithMembers = (
  memberCount: number,
  overrides?: Partial<Workspace>,
): {
  workspace: Workspace;
  owner: User;
  members: Array<{ user: User; member: WorkspaceMember }>;
} => {
  const owner = createUser();
  const workspace = createWorkspace({
    ownerId: owner.id,
    ...overrides,
  });

  const members: Array<{ user: User; member: WorkspaceMember }> = [];

  // Add owner as member
  members.push({
    user: owner,
    member: createWorkspaceOwnerMember(workspace.id, owner.id),
  });

  // Add additional members
  for (let i = 0; i < memberCount - 1; i++) {
    const user = createUser({ name: `Member ${i + 1}` });
    const member = createWorkspaceMember({
      workspaceId: workspace.id,
      userId: user.id,
      invitedBy: owner.id,
    });
    members.push({ user, member });
  }

  return { workspace, owner, members };
};

/**
 * Workspace factory builder for fluent API
 */
export class WorkspaceFactory {
  private workspace: Partial<Workspace> = {};
  private ownerUser?: User;

  static create(): WorkspaceFactory {
    return new WorkspaceFactory();
  }

  withId(id: string): WorkspaceFactory {
    this.workspace.id = id;
    return this;
  }

  withName(name: string): WorkspaceFactory {
    this.workspace.name = name;
    this.workspace.slug = generateSlug(name);
    return this;
  }

  withSlug(slug: string): WorkspaceFactory {
    this.workspace.slug = slug;
    return this;
  }

  withDescription(description: string): WorkspaceFactory {
    this.workspace.description = description;
    return this;
  }

  withOwner(owner: User): WorkspaceFactory {
    this.ownerUser = owner;
    this.workspace.ownerId = owner.id;
    return this;
  }

  withOwnerId(ownerId: string): WorkspaceFactory {
    this.workspace.ownerId = ownerId;
    return this;
  }

  withSettings(settings: Partial<WorkspaceSettings>): WorkspaceFactory {
    this.workspace.settings = {
      ...defaultSettings,
      ...settings,
    };
    return this;
  }

  withBranding(branding: NonNullable<WorkspaceSettings['branding']>): WorkspaceFactory {
    this.workspace.settings = {
      ...(this.workspace.settings ?? defaultSettings),
      branding,
    };
    this.workspace.logoUrl = branding.logoUrl ?? null;
    return this;
  }

  asDefault(): WorkspaceFactory {
    this.workspace.isDefault = true;
    return this;
  }

  withLimitedFeatures(): WorkspaceFactory {
    this.workspace.settings = {
      ...defaultSettings,
      features: {
        publicSharing: false,
        aiGeneration: false,
        collaboration: false,
      },
    };
    return this;
  }

  build(): Workspace {
    return createWorkspace(this.workspace);
  }

  buildWithOwner(): { workspace: Workspace; owner: User } {
    const owner = this.ownerUser ?? createUser();
    this.workspace.ownerId = owner.id;
    return {
      workspace: createWorkspace(this.workspace),
      owner,
    };
  }

  buildMany(count: number): Workspace[] {
    return Array.from({ length: count }, () => this.build());
  }
}

export default {
  createWorkspace,
  createWorkspaceWithOwner,
  createDefaultWorkspace,
  createWorkspaceWithSettings,
  createBrandedWorkspace,
  createLimitedWorkspace,
  createWorkspaces,
  createWorkspaceMember,
  createWorkspaceOwnerMember,
  createWorkspaceAdminMember,
  createWorkspaceGuestMember,
  createWorkspaceMembers,
  createWorkspaceWithMembers,
  WorkspaceFactory,
};
