/**
 * Test Factories Index
 *
 * Central export for all entity factories used in testing.
 * Provides factory functions, builder classes, and batch utilities.
 */

// User factories
export {
  createUser,
  createAdminUser,
  createViewerUser,
  createEditorUser,
  createOwnerUser,
  createGoogleUser,
  createGitHubUser,
  createUnverifiedUser,
  createUserWithNoCredits,
  createUserWithPreferences,
  createUsers,
  UserFactory,
} from './user.factory';

// Workspace factories
export {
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
} from './workspace.factory';

// Canvas factories
export {
  createNode,
  createTextNode,
  createFileNode,
  createLinkNode,
  createGroupNode,
  createEdge,
  createCanvas,
  createCanvasWithNodes,
  createComplexCanvas,
  createEmptyCanvas,
  createPublicCanvas,
  createArchivedCanvas,
  createCanvases,
  createFlowchartCanvas,
  createMindmapCanvas,
  CanvasFactory,
} from './canvas.factory';

// Folder factories
export {
  createFolder,
  createRootFolder,
  createChildFolder,
  createNestedFolders,
  createFolderTree,
  createFolderWithIcon,
  createColoredFolder,
  createArchivedFolder,
  createDeletedFolder,
  createSiblingFolders,
  createTestFolderStructure,
  FolderFactory,
} from './folder.factory';

// Team factories
export {
  createTeam,
  createNamedTeam,
  createTeams,
  createTeamMember,
  createTeamOwner,
  createTeamAdmin,
  createTeamRegularMember,
  createTeamMembers,
  createTeamWithMembers,
  createDevTeam,
  createDesignTeam,
  createMarketingTeam,
  createTestTeamStructure,
  TeamFactory,
} from './team.factory';

// Template factories
export {
  createTemplate,
  createOfficialTemplate,
  createCommunityTemplate,
  createWorkspaceTemplate,
  createFlowchartTemplate,
  createMindmapTemplate,
  createWireframeTemplate,
  createKanbanTemplate,
  createAllOfficialTemplates,
  createTemplates,
  createPopularTemplate,
  createDeletedTemplate,
  TemplateFactory,
} from './template.factory';

/**
 * Factory Builder for creating related entities with relationships
 *
 * @example
 * ```typescript
 * const data = await FactoryBuilder.create()
 *   .withUser()
 *   .withWorkspace()
 *   .withFolder()
 *   .withCanvas()
 *   .build();
 * ```
 */
import { User, Workspace, Folder, Canvas, Team, CanvasTemplate } from '../../src/entities';
import { createUser } from './user.factory';
import { createWorkspace } from './workspace.factory';
import { createRootFolder } from './folder.factory';
import { createCanvas } from './canvas.factory';
import { createTeam } from './team.factory';
import { createTemplate } from './template.factory';

export interface FactoryBuilderResult {
  user?: User;
  workspace?: Workspace;
  folder?: Folder;
  canvas?: Canvas;
  team?: Team;
  template?: CanvasTemplate;
  users?: User[];
  workspaces?: Workspace[];
  folders?: Folder[];
  canvases?: Canvas[];
  teams?: Team[];
  templates?: CanvasTemplate[];
}

export class FactoryBuilder {
  private result: FactoryBuilderResult = {};
  private options: {
    userCount?: number;
    workspaceCount?: number;
    folderCount?: number;
    canvasCount?: number;
    teamCount?: number;
    templateCount?: number;
  } = {};

  static create(): FactoryBuilder {
    return new FactoryBuilder();
  }

  /**
   * Add a user to the factory result
   */
  withUser(userOverrides?: Partial<User>): FactoryBuilder {
    this.result.user = createUser(userOverrides);
    return this;
  }

  /**
   * Add multiple users
   */
  withUsers(count: number, userOverrides?: Partial<User>): FactoryBuilder {
    this.result.users = Array.from({ length: count }, (_, i) =>
      createUser({
        name: `Test User ${i + 1}`,
        ...userOverrides,
      }),
    );
    return this;
  }

  /**
   * Add a workspace (requires user)
   */
  withWorkspace(workspaceOverrides?: Partial<Workspace>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.workspace = createWorkspace({
      ownerId: this.result.user!.id,
      ...workspaceOverrides,
    });
    return this;
  }

  /**
   * Add multiple workspaces
   */
  withWorkspaces(count: number, workspaceOverrides?: Partial<Workspace>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.workspaces = Array.from({ length: count }, (_, i) =>
      createWorkspace({
        ownerId: this.result.user!.id,
        name: `Workspace ${i + 1}`,
        ...workspaceOverrides,
      }),
    );
    return this;
  }

  /**
   * Add a folder (requires workspace)
   */
  withFolder(folderOverrides?: Partial<Folder>): FactoryBuilder {
    if (!this.result.workspace) {
      this.withWorkspace();
    }
    this.result.folder = createRootFolder(this.result.workspace!.id, {
      createdBy: this.result.user?.id,
      ...folderOverrides,
    });
    return this;
  }

  /**
   * Add multiple folders
   */
  withFolders(count: number, folderOverrides?: Partial<Folder>): FactoryBuilder {
    if (!this.result.workspace) {
      this.withWorkspace();
    }
    this.result.folders = Array.from({ length: count }, (_, i) =>
      createRootFolder(this.result.workspace!.id, {
        name: `Folder ${i + 1}`,
        position: i,
        createdBy: this.result.user?.id,
        ...folderOverrides,
      }),
    );
    return this;
  }

  /**
   * Add a canvas (requires user, optionally folder)
   */
  withCanvas(canvasOverrides?: Partial<Canvas>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.canvas = createCanvas({
      ownerId: this.result.user!.id,
      folderId: this.result.folder?.id ?? null,
      ...canvasOverrides,
    });
    return this;
  }

  /**
   * Add multiple canvases
   */
  withCanvases(count: number, canvasOverrides?: Partial<Canvas>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.canvases = Array.from({ length: count }, (_, i) =>
      createCanvas({
        ownerId: this.result.user!.id,
        folderId: this.result.folder?.id ?? null,
        name: `Canvas ${i + 1}`,
        position: i,
        ...canvasOverrides,
      }),
    );
    return this;
  }

  /**
   * Add a team (requires workspace)
   */
  withTeam(teamOverrides?: Partial<Team>): FactoryBuilder {
    if (!this.result.workspace) {
      this.withWorkspace();
    }
    this.result.team = createTeam({
      workspaceId: this.result.workspace!.id,
      ...teamOverrides,
    });
    return this;
  }

  /**
   * Add multiple teams
   */
  withTeams(count: number, teamOverrides?: Partial<Team>): FactoryBuilder {
    if (!this.result.workspace) {
      this.withWorkspace();
    }
    this.result.teams = Array.from({ length: count }, (_, i) =>
      createTeam({
        workspaceId: this.result.workspace!.id,
        name: `Team ${i + 1}`,
        ...teamOverrides,
      }),
    );
    return this;
  }

  /**
   * Add a template (requires user)
   */
  withTemplate(templateOverrides?: Partial<CanvasTemplate>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.template = createTemplate({
      createdBy: this.result.user!.id,
      workspaceId: this.result.workspace?.id ?? null,
      ...templateOverrides,
    });
    return this;
  }

  /**
   * Add multiple templates
   */
  withTemplates(count: number, templateOverrides?: Partial<CanvasTemplate>): FactoryBuilder {
    if (!this.result.user) {
      this.withUser();
    }
    this.result.templates = Array.from({ length: count }, (_, i) =>
      createTemplate({
        createdBy: this.result.user!.id,
        workspaceId: this.result.workspace?.id ?? null,
        name: `Template ${i + 1}`,
        ...templateOverrides,
      }),
    );
    return this;
  }

  /**
   * Build and return the factory result
   */
  build(): FactoryBuilderResult {
    return this.result;
  }
}

/**
 * Batch creation utilities
 */
export const BatchFactory = {
  /**
   * Create a complete test dataset
   */
  createTestDataset: (userCount = 5, workspacesPerUser = 2, canvasesPerWorkspace = 3) => {
    const users: User[] = [];
    const workspaces: Workspace[] = [];
    const canvases: Canvas[] = [];

    for (let i = 0; i < userCount; i++) {
      const user = createUser({ name: `Test User ${i + 1}` });
      users.push(user);

      for (let j = 0; j < workspacesPerUser; j++) {
        const workspace = createWorkspace({
          ownerId: user.id,
          name: `User ${i + 1} Workspace ${j + 1}`,
        });
        workspaces.push(workspace);

        for (let k = 0; k < canvasesPerWorkspace; k++) {
          const canvas = createCanvas({
            ownerId: user.id,
            name: `Canvas ${k + 1}`,
          });
          canvases.push(canvas);
        }
      }
    }

    return { users, workspaces, canvases };
  },

  /**
   * Create a permission testing dataset
   */
  createPermissionTestDataset: () => {
    const owner = createUser({ name: 'Owner' });
    const admin = createUser({ name: 'Admin' });
    const editor = createUser({ name: 'Editor' });
    const viewer = createUser({ name: 'Viewer' });
    const guest = createUser({ name: 'Guest' });

    const workspace = createWorkspace({ ownerId: owner.id });

    return {
      users: { owner, admin, editor, viewer, guest },
      workspace,
    };
  },

  /**
   * Create entities for stress testing
   */
  createStressTestData: (nodeCount: number) => {
    const user = createUser();
    const { createCanvasWithNodes } = require('./canvas.factory');
    const canvas = createCanvasWithNodes(nodeCount, { ownerId: user.id });

    return { user, canvas };
  },
};

export default {
  FactoryBuilder,
  BatchFactory,
};
