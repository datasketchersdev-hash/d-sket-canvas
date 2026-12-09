import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PlanLimitService } from '../../subscription/plan-limit.service';
import { BusinessException } from '../../../common/errors';
import { WorkspaceService } from '../workspace.service';
import {
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  User,
  Canvas,
  Team,
} from '../../../entities';
import { CacheService } from '../../../common/cache';

type MockRepo<T = any> = Record<string, jest.Mock>;

describe('WorkspaceService', () => {
  let service: WorkspaceService;
  let workspaceRepository: MockRepo;
  let memberRepository: MockRepo;
  let userRepository: MockRepo;
  let canvasRepository: MockRepo;
  let teamRepository: MockRepo;
  let cacheService: MockRepo;
  let dataSource: MockRepo;

  const mockUserId = 'user-owner-111';
  const mockOtherUserId = 'user-other-222';
  const mockWorkspaceId = 'ws-aaa-111';

  const mockOwner: Partial<User> = {
    id: mockUserId,
    name: 'Owner User',
    email: 'owner@test.dev',
    avatar: null,
  };

  const mockWorkspace: Partial<Workspace> = {
    id: mockWorkspaceId,
    name: 'Test Workspace',
    slug: 'test-workspace',
    description: 'A test workspace',
    iconUrl: null,
    logoUrl: null,
    settings: {},
    isDefault: false,
    ownerId: mockUserId,
    owner: mockOwner as User,
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
  };

  const mockDetailResponse = {
    id: mockWorkspaceId,
    name: 'Test Workspace',
    slug: 'test-workspace',
    description: 'A test workspace',
    iconUrl: null,
    logoUrl: null,
    settings: {},
    isDefault: false,
    owner: {
      id: mockUserId,
      name: 'Owner User',
      email: 'owner@test.dev',
      avatar: null,
    },
    memberCount: 1,
    teamCount: 0,
    canvasCount: 0,
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
  };

  beforeEach(async () => {
    workspaceRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      softDelete: jest.fn(),
    };

    memberRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      remove: jest.fn(),
      count: jest.fn(),
    };

    userRepository = {
      findOne: jest.fn(),
    };

    canvasRepository = {
      createQueryBuilder: jest.fn(),
    };

    teamRepository = {
      count: jest.fn(),
    };

    cacheService = {
      getOrSet: jest.fn((_key, fn) => fn()),
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      delByPattern: jest.fn(),
    };

    const insertQueryBuilder = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
    };

    dataSource = {
      transaction: jest.fn((callback: (manager: any) => unknown) => {
        const manager = {
          getRepository: jest.fn().mockReturnValue({
            createQueryBuilder: jest.fn().mockReturnValue({
              setLock: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue(null),
            }),
          }),
          findOne: jest.fn((entity: unknown, options: unknown) => {
            if (entity === Workspace) return workspaceRepository.findOne!(options);
            if (entity === User) return userRepository.findOne!(options);
            return Promise.resolve(null);
          }),
          count: jest.fn((entity: unknown, options: unknown) => {
            if (entity === Workspace) return Promise.resolve(0);
            return Promise.resolve(0);
          }),
          create: jest.fn((entity: unknown, data: unknown) => {
            if (entity === Workspace) return workspaceRepository.create!(data);
            if (entity === WorkspaceMember) return memberRepository.create!(data);
            return data;
          }),
          save: jest.fn((entity: unknown, data: unknown) => {
            if (entity === Workspace) return workspaceRepository.save!(data);
            if (entity === WorkspaceMember) return memberRepository.save!(data);
            return Promise.resolve(data);
          }),
          createQueryBuilder: jest.fn().mockReturnValue(insertQueryBuilder),
        };

        return callback(manager);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspaceService,
        { provide: getRepositoryToken(Workspace), useValue: workspaceRepository },
        { provide: getRepositoryToken(WorkspaceMember), useValue: memberRepository },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: getRepositoryToken(Canvas), useValue: canvasRepository },
        { provide: getRepositoryToken(Team), useValue: teamRepository },
        { provide: CacheService, useValue: cacheService },
        { provide: DataSource, useValue: dataSource },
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

    service = module.get<WorkspaceService>(WorkspaceService);

    jest.clearAllMocks();
  });

  // ---------------------------------------------------------------
  // 1. createWorkspace
  // ---------------------------------------------------------------
  describe('createWorkspace', () => {
    it('should create workspace and add owner as member', async () => {
      const createDto = { name: 'New WS', description: 'desc' };

      // slug check — no conflict
      workspaceRepository.findOne!.mockResolvedValueOnce(null);

      workspaceRepository.create!.mockReturnValue({
        ...mockWorkspace,
        name: 'New WS',
      } as Workspace);
      workspaceRepository.save!.mockResolvedValue({
        ...mockWorkspace,
        name: 'New WS',
      } as Workspace);

      memberRepository.create!.mockReturnValue({
        workspaceId: mockWorkspaceId,
        userId: mockUserId,
        role: WorkspaceMemberRole.OWNER,
      } as WorkspaceMember);
      memberRepository.save!.mockResolvedValue({} as WorkspaceMember);

      // Spy on getWorkspaceById to avoid deeply mocking internal calls
      jest.spyOn(service, 'getWorkspaceById').mockResolvedValue(mockDetailResponse as any);

      const result = await service.createWorkspace(createDto as any, mockUserId);

      expect(workspaceRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'New WS', ownerId: mockUserId }),
      );
      expect(memberRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserId,
          role: WorkspaceMemberRole.OWNER,
        }),
      );
      expect(result.id).toBe(mockWorkspaceId);
    });

    it('should throw ConflictException when slug already exists', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);

      await expect(
        service.createWorkspace({ name: 'Test Workspace' } as any, mockUserId),
      ).rejects.toThrow(BusinessException);
    });
  });

  // ---------------------------------------------------------------
  // 2. getOrCreateDefaultWorkspace
  // ---------------------------------------------------------------
  describe('getOrCreateDefaultWorkspace', () => {
    it('should return existing default workspace if found', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce({
        ...mockWorkspace,
        isDefault: true,
      } as Workspace);

      jest.spyOn(service, 'getWorkspaceById').mockResolvedValue(mockDetailResponse as any);

      const result = await service.getOrCreateDefaultWorkspace(mockUserId);

      expect(result.id).toBe(mockWorkspaceId);
      // Should NOT have created a new workspace
      expect(workspaceRepository.create).not.toHaveBeenCalled();
    });

    it('should create default workspace when none exists', async () => {
      // No existing default
      workspaceRepository.findOne!.mockResolvedValueOnce(null);
      userRepository.findOne!.mockResolvedValueOnce(mockOwner as User);

      workspaceRepository.create!.mockReturnValue({
        ...mockWorkspace,
        isDefault: true,
      } as Workspace);
      workspaceRepository.save!.mockResolvedValue({
        ...mockWorkspace,
        isDefault: true,
      } as Workspace);

      memberRepository.create!.mockReturnValue({} as WorkspaceMember);
      memberRepository.save!.mockResolvedValue({} as WorkspaceMember);

      jest.spyOn(service, 'getWorkspaceById').mockResolvedValue({
        ...mockDetailResponse,
        isDefault: true,
      } as any);

      const result = await service.getOrCreateDefaultWorkspace(mockUserId);

      expect(workspaceRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ isDefault: true, ownerId: mockUserId }),
      );
      expect(result.isDefault).toBe(true);
    });

    it('should throw NotFoundException when user not found', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(null);
      userRepository.findOne!.mockResolvedValueOnce(null);

      await expect(service.getOrCreateDefaultWorkspace(mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  // ---------------------------------------------------------------
  // 3. deleteWorkspace
  // ---------------------------------------------------------------
  describe('deleteWorkspace', () => {
    it('should allow owner to soft-delete workspace', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);
      workspaceRepository.softDelete!.mockResolvedValue({ affected: 1 } as any);

      await service.deleteWorkspace(mockWorkspaceId, mockUserId);

      expect(workspaceRepository.softDelete).toHaveBeenCalledWith(mockWorkspaceId);
    });

    it('should throw ForbiddenException when non-owner tries to delete', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);

      await expect(service.deleteWorkspace(mockWorkspaceId, mockOtherUserId)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should throw ForbiddenException when deleting default workspace', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce({
        ...mockWorkspace,
        isDefault: true,
      } as Workspace);

      await expect(service.deleteWorkspace(mockWorkspaceId, mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should throw NotFoundException when workspace not found', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(null);

      await expect(service.deleteWorkspace('non-existent', mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  // ---------------------------------------------------------------
  // 4. addMember
  // ---------------------------------------------------------------
  describe('addMember', () => {
    it('should allow owner to add a new member', async () => {
      const targetUserId = 'user-target-333';
      const addDto = { userId: targetUserId, role: WorkspaceMemberRole.MEMBER };

      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);

      // getUserRole: owner check — memberRepository.findOne returns owner membership
      memberRepository
        .findOne!.mockResolvedValueOnce(null) // getUserRole: userId !== ownerId path — but ownerId matches so it shortcuts
        .mockResolvedValueOnce(null); // duplicate check

      memberRepository.create!.mockReturnValue({
        id: 'member-new',
        workspaceId: mockWorkspaceId,
        userId: targetUserId,
        role: WorkspaceMemberRole.MEMBER,
        joinedAt: new Date(),
        invitedBy: mockUserId,
      } as WorkspaceMember);
      memberRepository.save!.mockResolvedValue({
        id: 'member-new',
        workspaceId: mockWorkspaceId,
        userId: targetUserId,
        role: WorkspaceMemberRole.MEMBER,
        joinedAt: new Date(),
        invitedBy: mockUserId,
      } as WorkspaceMember);

      userRepository.findOne!.mockResolvedValueOnce({
        id: targetUserId,
        name: 'Target User',
        email: 'target@test.dev',
        avatar: null,
      } as User);

      const result = await service.addMember(mockWorkspaceId, addDto as any, mockUserId);

      expect(result.userId).toBe(targetUserId);
      expect(result.role).toBe(WorkspaceMemberRole.MEMBER);
    });

    it('should throw ConflictException when user is already a member', async () => {
      const addDto = { userId: mockOtherUserId, role: WorkspaceMemberRole.MEMBER };

      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);
      // getUserRole returns OWNER (ownerId matches)
      // duplicate check returns existing member
      memberRepository.findOne!.mockResolvedValueOnce({
        userId: mockOtherUserId,
        role: WorkspaceMemberRole.MEMBER,
      } as WorkspaceMember);

      await expect(service.addMember(mockWorkspaceId, addDto as any, mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should throw ForbiddenException when regular member tries to add', async () => {
      const addDto = { userId: 'user-new', role: WorkspaceMemberRole.MEMBER };

      // Workspace with different owner so inviter is not owner
      workspaceRepository.findOne!.mockResolvedValueOnce({
        ...mockWorkspace,
        ownerId: 'someone-else',
      } as Workspace);
      // getUserRole: not owner, find member record — returns MEMBER role
      memberRepository.findOne!.mockResolvedValueOnce({
        role: WorkspaceMemberRole.MEMBER,
      } as WorkspaceMember);

      await expect(
        service.addMember(mockWorkspaceId, addDto as any, mockOtherUserId),
      ).rejects.toThrow(BusinessException);
    });
  });

  // ---------------------------------------------------------------
  // 5. removeMember
  // ---------------------------------------------------------------
  describe('removeMember', () => {
    it('should allow owner to remove a regular member', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);
      // getUserRole: ownerId matches → OWNER (no memberRepo call needed)
      // find target member
      memberRepository.findOne!.mockResolvedValueOnce({
        id: 'member-other',
        workspaceId: mockWorkspaceId,
        userId: mockOtherUserId,
        role: WorkspaceMemberRole.MEMBER,
      } as WorkspaceMember);
      memberRepository.remove!.mockResolvedValue({} as any);

      await service.removeMember(mockWorkspaceId, mockOtherUserId, mockUserId);

      expect(memberRepository.remove).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when trying to remove the owner', async () => {
      workspaceRepository.findOne!.mockResolvedValueOnce(mockWorkspace as Workspace);
      // find target member — target is the owner
      memberRepository.findOne!.mockResolvedValueOnce({
        id: 'member-owner',
        workspaceId: mockWorkspaceId,
        userId: mockUserId,
        role: WorkspaceMemberRole.OWNER,
      } as WorkspaceMember);

      await expect(service.removeMember(mockWorkspaceId, mockUserId, mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should allow self-removal for non-owner members', async () => {
      // Workspace owned by someone else
      workspaceRepository.findOne!.mockResolvedValueOnce({
        ...mockWorkspace,
        ownerId: 'someone-else',
      } as Workspace);
      // getUserRole for remover: not owner, check member record
      memberRepository
        .findOne!.mockResolvedValueOnce({
          role: WorkspaceMemberRole.MEMBER,
        } as WorkspaceMember) // getUserRole
        .mockResolvedValueOnce({
          id: 'member-self',
          workspaceId: mockWorkspaceId,
          userId: mockOtherUserId,
          role: WorkspaceMemberRole.MEMBER,
        } as WorkspaceMember); // find target

      memberRepository.remove!.mockResolvedValue({} as any);

      // removerId === memberId → self-removal, should succeed
      await service.removeMember(mockWorkspaceId, mockOtherUserId, mockOtherUserId);

      expect(memberRepository.remove).toHaveBeenCalled();
    });
  });
});
