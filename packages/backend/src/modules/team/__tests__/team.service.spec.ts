import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';

import { TeamService } from '../team.service';
import {
  Team,
  TeamMember,
  TeamMemberRole,
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  User,
} from '../../../entities';
import { PlanLimitService } from '../../subscription/plan-limit.service';

/**
 * TeamService Unit Tests
 *
 * Tests team management functionality including:
 * - Team CRUD operations
 * - Member management
 * - Permission checking
 * - N+1 query optimization (batch queries)
 */
describe('TeamService', () => {
  let service: TeamService;
  let teamRepository: Repository<Team>;
  let teamMemberRepository: Repository<TeamMember>;
  let workspaceRepository: Repository<Workspace>;
  let workspaceMemberRepository: Repository<WorkspaceMember>;
  let userRepository: Repository<User>;

  const mockWorkspace: Partial<Workspace> = {
    id: 'workspace-123',
    name: 'Test Workspace',
    ownerId: 'owner-123',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockTeam: Partial<Team> = {
    id: 'team-123',
    workspaceId: 'workspace-123',
    name: 'Test Team',
    description: 'A test team',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockUser: Partial<User> = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
    avatar: null,
  };

  const mockTeamMember: Partial<TeamMember> = {
    id: 'member-123',
    teamId: 'team-123',
    userId: 'user-123',
    role: TeamMemberRole.MEMBER,
    joinedAt: new Date(),
    user: mockUser as User,
  };

  const createMockQueryBuilder = () => ({
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
  });

  const mockTeamRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(() => createMockQueryBuilder()),
  };

  const mockTeamMemberRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(() => createMockQueryBuilder()),
  };

  const mockWorkspaceRepository = {
    findOne: jest.fn(),
  };

  const mockWorkspaceMemberRepository = {
    findOne: jest.fn(),
  };

  const mockUserRepository = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamService,
        {
          provide: getRepositoryToken(Team),
          useValue: mockTeamRepository,
        },
        {
          provide: getRepositoryToken(TeamMember),
          useValue: mockTeamMemberRepository,
        },
        {
          provide: getRepositoryToken(Workspace),
          useValue: mockWorkspaceRepository,
        },
        {
          provide: getRepositoryToken(WorkspaceMember),
          useValue: mockWorkspaceMemberRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: PlanLimitService,
          useValue: {
            getFeatures: jest.fn().mockResolvedValue({
              maxCanvasesPerWorkspace: -1,
              maxTeamMembers: -1,
              maxWorkspaces: -1,
              maxStorageMb: -1,
            }),
          },
        },
      ],
    }).compile();

    service = module.get<TeamService>(TeamService);
    teamRepository = module.get<Repository<Team>>(getRepositoryToken(Team));
    teamMemberRepository = module.get<Repository<TeamMember>>(getRepositoryToken(TeamMember));
    workspaceRepository = module.get<Repository<Workspace>>(getRepositoryToken(Workspace));
    workspaceMemberRepository = module.get<Repository<WorkspaceMember>>(
      getRepositoryToken(WorkspaceMember),
    );
    userRepository = module.get<Repository<User>>(getRepositoryToken(User));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createTeam', () => {
    it('should create a team and add creator as owner', async () => {
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.ADMIN,
      });
      // First findOne: uniqueness check (null = no duplicate)
      // Second findOne: getTeamById after create (return the team)
      mockTeamRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(mockTeam);
      mockTeamRepository.create.mockReturnValue(mockTeam);
      mockTeamRepository.save.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.create.mockReturnValue(mockTeamMember);
      mockTeamMemberRepository.save.mockResolvedValue(mockTeamMember);
      mockTeamMemberRepository.findOne.mockResolvedValue({
        ...mockTeamMember,
        role: TeamMemberRole.OWNER,
      });
      mockTeamMemberRepository.count.mockResolvedValue(1);

      const result = await service.createTeam(
        'workspace-123',
        {
          name: 'New Team',
          description: 'Description',
        },
        'user-123',
      );

      expect(result).toBeDefined();
      expect(result.name).toBe('Test Team');
      expect(mockTeamRepository.create).toHaveBeenCalled();
      expect(mockTeamMemberRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          role: TeamMemberRole.OWNER,
        }),
      );
    });

    it('should throw ConflictException when team name already exists', async () => {
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.ADMIN,
      });
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);

      await expect(
        service.createTeam(
          'workspace-123',
          {
            name: 'Test Team',
          },
          'user-123',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ForbiddenException when user is not workspace admin', async () => {
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });

      await expect(
        service.createTeam(
          'workspace-123',
          {
            name: 'New Team',
          },
          'non-admin-123',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getTeams', () => {
    it('should return teams with member counts using batch query', async () => {
      const teams = [
        { ...mockTeam, id: 'team-1' },
        { ...mockTeam, id: 'team-2' },
        { ...mockTeam, id: 'team-3' },
      ];

      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });
      mockTeamRepository.find.mockResolvedValue(teams);

      // Mock batch query for member counts
      const mockQueryBuilder = createMockQueryBuilder();
      mockQueryBuilder.getRawMany.mockResolvedValue([
        { teamId: 'team-1', count: '5' },
        { teamId: 'team-2', count: '3' },
        { teamId: 'team-3', count: '8' },
      ]);
      mockTeamMemberRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      const result = await service.getTeams('workspace-123', 'user-123');

      expect(result.items).toHaveLength(3);
      expect(result.items[0].memberCount).toBe(5);
      expect(result.items[1].memberCount).toBe(3);
      expect(result.items[2].memberCount).toBe(8);

      // Verify batch query was used (not N individual queries)
      expect(mockTeamMemberRepository.createQueryBuilder).toHaveBeenCalledTimes(1);
    });

    it('should return empty list when no teams exist', async () => {
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });
      mockTeamRepository.find.mockResolvedValue([]);

      const result = await service.getTeams('workspace-123', 'user-123');

      expect(result.items).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('should throw ForbiddenException when user has no workspace access', async () => {
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue(null);

      await expect(service.getTeams('workspace-123', 'unauthorized-user')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('getTeamById', () => {
    it('should return team details with owner info', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });
      mockTeamMemberRepository.findOne.mockResolvedValue({
        ...mockTeamMember,
        role: TeamMemberRole.OWNER,
      });
      mockTeamMemberRepository.count.mockResolvedValue(5);

      const result = await service.getTeamById('team-123', 'user-123');

      expect(result).toBeDefined();
      expect(result.id).toBe('team-123');
      expect(result.memberCount).toBe(5);
    });

    it('should throw NotFoundException when team not found', async () => {
      mockTeamRepository.findOne.mockResolvedValue(null);

      await expect(service.getTeamById('nonexistent', 'user-123')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('addMember', () => {
    it('should add member to team', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.ADMIN }) // inviter is admin
        .mockResolvedValueOnce(null); // target is not a member
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });
      mockTeamMemberRepository.create.mockReturnValue(mockTeamMember);
      mockTeamMemberRepository.save.mockResolvedValue(mockTeamMember);
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.addMember(
        'team-123',
        { userId: 'new-user-123', role: TeamMemberRole.MEMBER },
        'admin-123',
      );

      expect(result).toBeDefined();
      expect(mockTeamMemberRepository.create).toHaveBeenCalled();
    });

    it('should throw ConflictException when user is already a member', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.ADMIN })
        .mockResolvedValueOnce(mockTeamMember); // already a member
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });

      await expect(
        service.addMember(
          'team-123',
          { userId: 'user-123', role: TeamMemberRole.MEMBER },
          'admin-123',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ForbiddenException when trying to add owner role', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.ADMIN }) // checkTeamAdmin
        .mockResolvedValueOnce(null); // existing member check (not a member)
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });

      await expect(
        service.addMember(
          'team-123',
          { userId: 'new-user', role: TeamMemberRole.OWNER },
          'admin-123',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('updateMemberRole', () => {
    it('should update member role', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.OWNER }) // updater is owner
        .mockResolvedValueOnce({ ...mockTeamMember, user: mockUser }); // target member
      mockTeamMemberRepository.save.mockResolvedValue({
        ...mockTeamMember,
        role: TeamMemberRole.ADMIN,
      });

      const result = await service.updateMemberRole(
        'team-123',
        'user-123',
        { role: TeamMemberRole.ADMIN },
        'owner-123',
      );

      expect(result.role).toBe(TeamMemberRole.ADMIN);
    });

    it('should throw ForbiddenException when changing owner role', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.OWNER })
        .mockResolvedValueOnce({ role: TeamMemberRole.OWNER, user: mockUser });

      await expect(
        service.updateMemberRole(
          'team-123',
          'owner-123',
          { role: TeamMemberRole.MEMBER },
          'owner-123',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('removeMember', () => {
    it('should remove member from team', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.ADMIN })
        .mockResolvedValueOnce(mockTeamMember);
      mockTeamMemberRepository.remove.mockResolvedValue(mockTeamMember);

      await expect(
        service.removeMember('team-123', 'user-123', 'admin-123'),
      ).resolves.not.toThrow();
    });

    it('should allow self-removal', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne.mockResolvedValue(mockTeamMember);
      mockTeamMemberRepository.remove.mockResolvedValue(mockTeamMember);

      await expect(service.removeMember('team-123', 'user-123', 'user-123')).resolves.not.toThrow();
    });

    it('should throw ForbiddenException when removing team owner', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne
        .mockResolvedValueOnce({ role: TeamMemberRole.ADMIN })
        .mockResolvedValueOnce({ role: TeamMemberRole.OWNER });

      await expect(service.removeMember('team-123', 'owner-123', 'admin-123')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('deleteTeam', () => {
    it('should delete team when user is team owner', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      mockTeamMemberRepository.findOne.mockResolvedValue({
        role: TeamMemberRole.OWNER,
      });
      mockTeamRepository.remove.mockResolvedValue(mockTeam);

      await expect(service.deleteTeam('team-123', 'owner-123')).resolves.not.toThrow();
    });

    it('should throw NotFoundException when team not found', async () => {
      mockTeamRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteTeam('nonexistent', 'user-123')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user is not owner or workspace admin', async () => {
      mockTeamRepository.findOne.mockResolvedValue(mockTeam);
      // isTeamOwner checks for role: OWNER, returns null (not owner)
      mockTeamMemberRepository.findOne.mockResolvedValue(null);
      // isWorkspaceAdmin: workspace findOne
      mockWorkspaceRepository.findOne.mockResolvedValue(mockWorkspace);
      // isWorkspaceAdmin: workspace member check
      mockWorkspaceMemberRepository.findOne.mockResolvedValue({
        role: WorkspaceMemberRole.MEMBER,
      });

      await expect(service.deleteTeam('team-123', 'member-123')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
