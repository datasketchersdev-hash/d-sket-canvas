import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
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
import { PlanLimitService } from '../../subscription/plan-limit.service';

/* ------------------------------------------------------------------ */
/*  Shared fixtures                                                    */
/* ------------------------------------------------------------------ */

const OWNER_ID = 'user-owner-1';
const MEMBER_ID = 'user-member-2';
const STRANGER_ID = 'user-stranger-3';

const makeUser = (overrides: Partial<User> = {}): Partial<User> => ({
  id: OWNER_ID,
  name: 'Test Owner',
  email: 'owner@test.dev',
  avatar: null,
  ...overrides,
});

const makeWorkspace = (overrides: Partial<Workspace> = {}): Partial<Workspace> => ({
  id: 'ws-1',
  name: 'My Workspace',
  slug: 'my-workspace',
  description: null,
  iconUrl: null,
  logoUrl: null,
  settings: {},
  isDefault: false,
  ownerId: OWNER_ID,
  owner: makeUser() as User,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

/* ------------------------------------------------------------------ */
/*  Mock repositories                                                  */
/* ------------------------------------------------------------------ */

const mockWorkspaceRepo = {
  findOne: jest.fn(),
  find: jest.fn(),
  create: jest.fn((d: any) => ({ id: 'ws-1', ...d })),
  save: jest.fn(async (e: any) => e),
  update: jest.fn(),
  delete: jest.fn(),
  softDelete: jest.fn(),
  createQueryBuilder: jest.fn(),
};

const mockMemberRepo = {
  findOne: jest.fn(),
  find: jest.fn(),
  create: jest.fn((d: any) => ({ id: 'm-1', ...d })),
  save: jest.fn(async (e: any) => e),
  delete: jest.fn(),
  remove: jest.fn(),
  count: jest.fn().mockResolvedValue(1),
};

const mockUserRepo = {
  findOne: jest.fn(),
};

const mockCanvasRepo = {
  count: jest.fn().mockResolvedValue(0),
  createQueryBuilder: jest.fn(() => ({
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getCount: jest.fn().mockResolvedValue(0),
  })),
};

const mockTeamRepo = {
  find: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(0),
};

const mockCacheService = {
  getOrSet: jest.fn((_k: string, fn: () => any) => fn()),
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  delByPattern: jest.fn(),
};

/* ------------------------------------------------------------------ */
/*  Module bootstrap                                                   */
/* ------------------------------------------------------------------ */

describe('WorkspaceService (real)', () => {
  let service: WorkspaceService;

  beforeEach(async () => {
    jest.resetAllMocks();

    // Re-establish default implementations after reset
    mockWorkspaceRepo.create.mockImplementation((d: any) => ({ id: 'ws-1', ...d }));
    mockWorkspaceRepo.save.mockImplementation(async (e: any) => e);
    mockMemberRepo.create.mockImplementation((d: any) => ({ id: 'm-1', ...d }));
    mockMemberRepo.save.mockImplementation(async (e: any) => e);
    mockMemberRepo.count.mockResolvedValue(1);
    mockTeamRepo.count.mockResolvedValue(0);
    mockCanvasRepo.createQueryBuilder.mockReturnValue({
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
    });
    mockCacheService.getOrSet.mockImplementation((_k: string, fn: () => any) => fn());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspaceService,
        { provide: getRepositoryToken(Workspace), useValue: mockWorkspaceRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: mockMemberRepo },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: getRepositoryToken(Team), useValue: mockTeamRepo },
        { provide: CacheService, useValue: mockCacheService },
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
        {
          provide: DataSource,
          useValue: {
            transaction: jest.fn(async (cb: (manager: any) => any) => {
              const manager = {
                getRepository: jest.fn().mockReturnValue({
                  createQueryBuilder: jest.fn().mockReturnValue({
                    setLock: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    getOne: jest.fn().mockResolvedValue(null),
                  }),
                }),
                findOne: jest.fn((entity: unknown, options: unknown) => {
                  if (entity === Workspace) return mockWorkspaceRepo.findOne(options);
                  if (entity === User) return mockUserRepo.findOne(options);
                  return Promise.resolve(null);
                }),
                count: jest.fn().mockResolvedValue(0),
                create: jest.fn((entity: unknown, data: any): any => {
                  if (entity === Workspace) return mockWorkspaceRepo.create(data);
                  if (entity === WorkspaceMember) return mockMemberRepo.create(data);
                  return { id: 'ws-new', ...data };
                }),
                save: jest.fn((entity: unknown, data: any): Promise<any> => {
                  if (entity === Workspace) return mockWorkspaceRepo.save(data);
                  if (entity === WorkspaceMember) return mockMemberRepo.save(data);
                  return Promise.resolve(data);
                }),
                createQueryBuilder: jest.fn().mockReturnValue({
                  insert: jest.fn().mockReturnThis(),
                  into: jest.fn().mockReturnThis(),
                  values: jest.fn().mockReturnThis(),
                  orIgnore: jest.fn().mockReturnThis(),
                  execute: jest.fn().mockResolvedValue({}),
                }),
              };
              return cb(manager);
            }),
          },
        },
      ],
    }).compile();

    service = module.get<WorkspaceService>(WorkspaceService);
  });

  /* ================================================================ */
  /*  createWorkspace                                                  */
  /* ================================================================ */

  describe('createWorkspace', () => {
    it('should create workspace, generate slug, and add owner member', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(null); // slug check — no conflict
      const spy = jest
        .spyOn(service, 'getWorkspaceById')
        .mockResolvedValueOnce(makeWorkspace() as any);

      const result = await service.createWorkspace({ name: 'My Workspace' }, OWNER_ID);

      // Slug derived from name
      expect(mockWorkspaceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ slug: 'my-workspace', ownerId: OWNER_ID }),
      );
      // Owner member created with OWNER role
      expect(mockMemberRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: OWNER_ID,
          role: WorkspaceMemberRole.OWNER,
        }),
      );
      expect(mockMemberRepo.save).not.toHaveBeenCalled();
      expect(spy).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should throw ConflictException when slug already exists', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(makeWorkspace()); // slug conflict

      await expect(
        service.createWorkspace({ name: 'My Workspace', slug: 'my-workspace' }, OWNER_ID),
      ).rejects.toThrow(BusinessException);
    });
  });

  /* ================================================================ */
  /*  getOrCreateDefaultWorkspace                                      */
  /* ================================================================ */

  describe('getOrCreateDefaultWorkspace', () => {
    it('should return existing default workspace', async () => {
      const ws = makeWorkspace({ isDefault: true });
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(ws); // existing default found
      const spy = jest.spyOn(service, 'getWorkspaceById').mockResolvedValueOnce(ws as any);

      const result = await service.getOrCreateDefaultWorkspace(OWNER_ID);

      expect(result).toBeDefined();
      expect(spy).toHaveBeenCalledWith(ws.id, OWNER_ID);
      // Should NOT create a new workspace
      expect(mockWorkspaceRepo.create).not.toHaveBeenCalled();
    });

    it('should create new default workspace when none exists', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(null); // no existing default
      mockUserRepo.findOne.mockResolvedValueOnce(makeUser());
      const spy = jest
        .spyOn(service, 'getWorkspaceById')
        .mockResolvedValueOnce(makeWorkspace({ isDefault: true }) as any);

      const result = await service.getOrCreateDefaultWorkspace(OWNER_ID);

      expect(mockWorkspaceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ isDefault: true, ownerId: OWNER_ID }),
      );
      expect(mockWorkspaceRepo.save).toHaveBeenCalled();
      expect(mockMemberRepo.save).not.toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should throw NotFoundException when user does not exist', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(null); // no default ws
      mockUserRepo.findOne.mockResolvedValueOnce(null); // user not found

      await expect(service.getOrCreateDefaultWorkspace('nonexistent')).rejects.toThrow(
        BusinessException,
      );
    });
  });

  /* ================================================================ */
  /*  getWorkspaceById                                                 */
  /* ================================================================ */

  describe('getWorkspaceById', () => {
    it('should return workspace detail when user is owner', async () => {
      const ws = makeWorkspace();
      // cacheService.getOrSet calls the factory — workspaceRepo.findOne
      mockWorkspaceRepo.findOne
        .mockResolvedValueOnce(ws) // factory: findOne with relations
        .mockResolvedValueOnce(ws); // userHasAccess: findOne select
      mockMemberRepo.count.mockResolvedValueOnce(2);
      mockTeamRepo.count.mockResolvedValueOnce(1);

      const result = await service.getWorkspaceById('ws-1', OWNER_ID);

      expect(result).toMatchObject({
        id: 'ws-1',
        name: 'My Workspace',
        memberCount: 2,
        teamCount: 1,
      });
    });

    it('should throw ForbiddenException for non-member user', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne
        .mockResolvedValueOnce(ws) // factory
        .mockResolvedValueOnce({ ...ws, ownerId: OWNER_ID }); // userHasAccess — different owner
      mockMemberRepo.findOne.mockResolvedValueOnce(null); // not a member

      await expect(service.getWorkspaceById('ws-1', STRANGER_ID)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should throw NotFoundException when workspace does not exist', async () => {
      // factory returns null
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.getWorkspaceById('ws-missing', OWNER_ID)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  /* ================================================================ */
  /*  updateWorkspace                                                  */
  /* ================================================================ */

  describe('updateWorkspace', () => {
    it('should update workspace when user is owner', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(ws); // find ws
      // getUserRole: OWNER_ID === ownerId — returns OWNER, no memberRepo.findOne
      const spy = jest
        .spyOn(service, 'getWorkspaceById')
        .mockResolvedValueOnce({ ...ws, name: 'Updated' } as any);

      const result = await service.updateWorkspace('ws-1', { name: 'Updated' }, OWNER_ID);

      expect(mockWorkspaceRepo.save).toHaveBeenCalled();
      expect(result.name).toBe('Updated');
    });

    it('should throw ForbiddenException when non-owner/non-admin updates', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(ws);
      mockMemberRepo.findOne.mockResolvedValueOnce({
        role: WorkspaceMemberRole.MEMBER,
      }); // getUserRole

      await expect(
        service.updateWorkspace('ws-1', { name: 'Hacked' }, STRANGER_ID),
      ).rejects.toThrow(BusinessException);
    });

    it('should throw ConflictException on slug conflict', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne
        .mockResolvedValueOnce(ws) // find ws
        .mockResolvedValueOnce(makeWorkspace({ id: 'ws-other', slug: 'taken' })); // slug check
      // getUserRole: OWNER_ID === ownerId — returns OWNER, no memberRepo.findOne

      await expect(service.updateWorkspace('ws-1', { slug: 'taken' }, OWNER_ID)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  /* ================================================================ */
  /*  deleteWorkspace                                                  */
  /* ================================================================ */

  describe('deleteWorkspace', () => {
    it('should soft-delete workspace when user is owner', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(makeWorkspace());

      await service.deleteWorkspace('ws-1', OWNER_ID);

      expect(mockWorkspaceRepo.softDelete).toHaveBeenCalledWith('ws-1');
    });

    it('should throw ForbiddenException when non-owner tries to delete', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(makeWorkspace());

      await expect(service.deleteWorkspace('ws-1', STRANGER_ID)).rejects.toThrow(BusinessException);
    });

    it('should throw ForbiddenException for default workspace', async () => {
      mockWorkspaceRepo.findOne.mockResolvedValueOnce(makeWorkspace({ isDefault: true }));

      await expect(service.deleteWorkspace('ws-1', OWNER_ID)).rejects.toThrow(BusinessException);
    });
  });

  /* ================================================================ */
  /*  addMember                                                        */
  /* ================================================================ */

  describe('addMember', () => {
    it('should add a new member successfully', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => null);
      mockUserRepo.findOne.mockImplementation(async () =>
        makeUser({ id: MEMBER_ID, name: 'Member', email: 'member@test.dev' }),
      );

      const result = await service.addMember(
        'ws-1',
        { userId: MEMBER_ID, role: WorkspaceMemberRole.MEMBER },
        OWNER_ID,
      );

      expect(mockMemberRepo.create).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.userId).toBe(MEMBER_ID);
    });

    it('should throw ConflictException for duplicate member', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => ({
        id: 'm-existing',
        workspaceId: 'ws-1',
        userId: MEMBER_ID,
      }));

      await expect(
        service.addMember(
          'ws-1',
          { userId: MEMBER_ID, role: WorkspaceMemberRole.MEMBER },
          OWNER_ID,
        ),
      ).rejects.toThrow(BusinessException);
    });

    it('should throw ForbiddenException when non-admin invites', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => ({
        role: WorkspaceMemberRole.MEMBER,
      }));

      await expect(
        service.addMember(
          'ws-1',
          { userId: 'new-user', role: WorkspaceMemberRole.MEMBER },
          STRANGER_ID,
        ),
      ).rejects.toThrow(BusinessException);
    });
  });

  /* ================================================================ */
  /*  removeMember                                                     */
  /* ================================================================ */

  describe('removeMember', () => {
    it('should remove a member when remover is owner', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => ({
        id: 'm-1',
        role: WorkspaceMemberRole.MEMBER,
        workspaceId: 'ws-1',
        userId: MEMBER_ID,
      }));

      await service.removeMember('ws-1', MEMBER_ID, OWNER_ID);

      expect(mockMemberRepo.remove).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when trying to remove the owner', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => ({
        id: 'm-owner',
        role: WorkspaceMemberRole.OWNER,
        userId: OWNER_ID,
      }));

      await expect(service.removeMember('ws-1', OWNER_ID, OWNER_ID)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should allow self-removal for non-owner member', async () => {
      const ws = makeWorkspace();
      mockWorkspaceRepo.findOne.mockImplementation(async () => ws);
      mockMemberRepo.findOne.mockImplementation(async () => ({
        id: 'm-1',
        role: WorkspaceMemberRole.MEMBER,
        userId: MEMBER_ID,
      }));

      await service.removeMember('ws-1', MEMBER_ID, MEMBER_ID);

      expect(mockMemberRepo.remove).toHaveBeenCalled();
    });
  });
});
