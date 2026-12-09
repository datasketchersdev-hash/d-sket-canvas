/**
 * Team Factory
 *
 * Factory functions for creating Team and TeamMember entities in tests.
 */

import { v4 as uuidv4 } from 'uuid';
import { Team, TeamMember, TeamMemberRole, User } from '../../src/entities';
import { createUser } from './user.factory';

/**
 * Create a basic team entity
 */
export const createTeam = (overrides?: Partial<Team>): Team => {
  const team = new Team();

  team.id = overrides?.id ?? uuidv4();
  team.workspaceId = overrides?.workspaceId ?? uuidv4();
  team.name = overrides?.name ?? `Team ${Date.now()}`;
  team.description = overrides?.description ?? 'Test team description';
  team.createdAt = overrides?.createdAt ?? new Date();
  team.updatedAt = overrides?.updatedAt ?? new Date();

  return team;
};

/**
 * Create a team with a specific name
 */
export const createNamedTeam = (
  name: string,
  workspaceId: string,
  overrides?: Partial<Team>,
): Team => {
  return createTeam({
    name,
    workspaceId,
    ...overrides,
  });
};

/**
 * Create multiple teams
 */
export const createTeams = (
  workspaceId: string,
  count: number,
  overrides?: Partial<Team>,
): Team[] => {
  return Array.from({ length: count }, (_, index) =>
    createTeam({
      workspaceId,
      name: `Team ${index + 1}`,
      ...overrides,
    }),
  );
};

/**
 * Create a team member entity
 */
export const createTeamMember = (overrides?: Partial<TeamMember>): TeamMember => {
  const member = new TeamMember();

  member.id = overrides?.id ?? uuidv4();
  member.teamId = overrides?.teamId ?? uuidv4();
  member.userId = overrides?.userId ?? uuidv4();
  member.role = overrides?.role ?? TeamMemberRole.MEMBER;
  member.joinedAt = overrides?.joinedAt ?? new Date();
  member.invitedBy = overrides?.invitedBy ?? null;

  return member;
};

/**
 * Create a team owner member
 */
export const createTeamOwner = (
  teamId: string,
  userId: string,
  overrides?: Partial<TeamMember>,
): TeamMember => {
  return createTeamMember({
    teamId,
    userId,
    role: TeamMemberRole.OWNER,
    ...overrides,
  });
};

/**
 * Create a team admin member
 */
export const createTeamAdmin = (
  teamId: string,
  userId: string,
  overrides?: Partial<TeamMember>,
): TeamMember => {
  return createTeamMember({
    teamId,
    userId,
    role: TeamMemberRole.ADMIN,
    ...overrides,
  });
};

/**
 * Create a regular team member
 */
export const createTeamRegularMember = (
  teamId: string,
  userId: string,
  overrides?: Partial<TeamMember>,
): TeamMember => {
  return createTeamMember({
    teamId,
    userId,
    role: TeamMemberRole.MEMBER,
    ...overrides,
  });
};

/**
 * Create multiple team members
 */
export const createTeamMembers = (
  teamId: string,
  userIds: string[],
  role?: TeamMemberRole,
): TeamMember[] => {
  return userIds.map(userId =>
    createTeamMember({
      teamId,
      userId,
      role: role ?? TeamMemberRole.MEMBER,
    }),
  );
};

/**
 * Create a team with members
 */
export const createTeamWithMembers = (
  workspaceId: string,
  memberCount: number,
  overrides?: Partial<Team>,
): {
  team: Team;
  owner: User;
  members: Array<{ user: User; member: TeamMember }>;
} => {
  const owner = createUser();
  const team = createTeam({
    workspaceId,
    ...overrides,
  });

  const members: Array<{ user: User; member: TeamMember }> = [];

  // Add owner as team owner
  members.push({
    user: owner,
    member: createTeamOwner(team.id, owner.id),
  });

  // Add additional members
  for (let i = 0; i < memberCount - 1; i++) {
    const user = createUser({ name: `Team Member ${i + 1}` });
    const member = createTeamMember({
      teamId: team.id,
      userId: user.id,
      invitedBy: owner.id,
    });
    members.push({ user, member });
  }

  return { team, owner, members };
};

/**
 * Create development team preset
 */
export const createDevTeam = (workspaceId: string, overrides?: Partial<Team>): Team => {
  return createTeam({
    workspaceId,
    name: 'Development Team',
    description: 'Software development team',
    ...overrides,
  });
};

/**
 * Create design team preset
 */
export const createDesignTeam = (workspaceId: string, overrides?: Partial<Team>): Team => {
  return createTeam({
    workspaceId,
    name: 'Design Team',
    description: 'UI/UX design team',
    ...overrides,
  });
};

/**
 * Create marketing team preset
 */
export const createMarketingTeam = (workspaceId: string, overrides?: Partial<Team>): Team => {
  return createTeam({
    workspaceId,
    name: 'Marketing Team',
    description: 'Marketing and communications team',
    ...overrides,
  });
};

/**
 * Create a complete team structure for testing
 */
export const createTestTeamStructure = (
  workspaceId: string,
): {
  teams: Team[];
  members: TeamMember[];
  users: User[];
} => {
  const teams: Team[] = [];
  const members: TeamMember[] = [];
  const users: User[] = [];

  // Create owner
  const owner = createUser({ name: 'Team Owner' });
  users.push(owner);

  // Create dev team
  const devTeam = createDevTeam(workspaceId);
  teams.push(devTeam);

  // Create design team
  const designTeam = createDesignTeam(workspaceId);
  teams.push(designTeam);

  // Add owner to all teams
  members.push(createTeamOwner(devTeam.id, owner.id));
  members.push(createTeamOwner(designTeam.id, owner.id));

  // Create and add dev team members
  for (let i = 0; i < 3; i++) {
    const dev = createUser({ name: `Developer ${i + 1}` });
    users.push(dev);
    members.push(createTeamRegularMember(devTeam.id, dev.id, { invitedBy: owner.id }));
  }

  // Create and add design team members
  for (let i = 0; i < 2; i++) {
    const designer = createUser({ name: `Designer ${i + 1}` });
    users.push(designer);
    members.push(
      createTeamRegularMember(designTeam.id, designer.id, {
        invitedBy: owner.id,
      }),
    );
  }

  // Create admin for dev team
  const devAdmin = createUser({ name: 'Dev Lead' });
  users.push(devAdmin);
  members.push(createTeamAdmin(devTeam.id, devAdmin.id, { invitedBy: owner.id }));

  return { teams, members, users };
};

/**
 * Team factory builder for fluent API
 */
export class TeamFactory {
  private team: Partial<Team> = {};
  private membersList: Array<{ user: User; role: TeamMemberRole }> = [];

  static create(): TeamFactory {
    return new TeamFactory();
  }

  withId(id: string): TeamFactory {
    this.team.id = id;
    return this;
  }

  withName(name: string): TeamFactory {
    this.team.name = name;
    return this;
  }

  withDescription(description: string): TeamFactory {
    this.team.description = description;
    return this;
  }

  inWorkspace(workspaceId: string): TeamFactory {
    this.team.workspaceId = workspaceId;
    return this;
  }

  addOwner(user?: User): TeamFactory {
    this.membersList.push({
      user: user ?? createUser(),
      role: TeamMemberRole.OWNER,
    });
    return this;
  }

  addAdmin(user?: User): TeamFactory {
    this.membersList.push({
      user: user ?? createUser(),
      role: TeamMemberRole.ADMIN,
    });
    return this;
  }

  addMember(user?: User): TeamFactory {
    this.membersList.push({
      user: user ?? createUser(),
      role: TeamMemberRole.MEMBER,
    });
    return this;
  }

  addMembers(count: number): TeamFactory {
    for (let i = 0; i < count; i++) {
      this.addMember();
    }
    return this;
  }

  build(): Team {
    return createTeam(this.team);
  }

  buildWithMembers(): {
    team: Team;
    members: Array<{ user: User; member: TeamMember }>;
  } {
    const team = this.build();
    const members = this.membersList.map(({ user, role }) => ({
      user,
      member: createTeamMember({
        teamId: team.id,
        userId: user.id,
        role,
      }),
    }));

    return { team, members };
  }

  buildMany(count: number): Team[] {
    return Array.from({ length: count }, (_, i) =>
      createTeam({
        ...this.team,
        name: `${this.team.name ?? 'Team'} ${i + 1}`,
      }),
    );
  }
}

export default {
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
};
