import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InvitationService } from '../invitation.service';
import {
  Invitation,
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  Team,
  TeamMember,
  Canvas,
  CanvasPermission,
  User,
} from '../../../entities';
import { PermissionService } from '../../permission';
import { InvitationType } from '../dto';

// ─── helpers ───────────────────────────────────────────────────────────
const mockRepository = () => ({
  findOne: jest.fn(),
  find: jest.fn(),
  save: jest.fn(),
  create: jest.fn(),
  createQueryBuilder: jest.fn(),
  delete: jest.fn(),
  remove: jest.fn(),
});

const chainableQb = (result: any) => {
  const qb: Record<string, jest.Mock> = {};
  const self = () => qb;
  qb.leftJoinAndSelect = jest.fn().mockImplementation(self);
  qb.where = jest.fn().mockImplementation(self);
  qb.andWhere = jest.fn().mockImplementation(self);
  qb.orderBy = jest.fn().mockImplementation(self);
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
};

// ─── ids / fixtures ────────────────────────────────────────────────────
const INVITER_ID = 'inviter-uuid';
const INVITEE_ID = 'invitee-uuid';
const WORKSPACE_ID = 'ws-uuid';
const INVITATION_ID = 'inv-uuid';
const TOKEN = 'a]'.repeat(32); // 64-char hex stand-in

const mockUser = (overrides: Partial<User> = {}): Partial<User> => ({
  id: INVITEE_ID,
  name: 'Invitee',
  email: 'invitee@example.com',
  avatar: null,
  ...overrides,
});

const mockInviterUser = (): Partial<User> => ({
  id: INVITER_ID,
  name: 'Inviter',
  email: 'inviter@example.com',
  avatar: null,
});

const mockInvitation = (overrides: Partial<Invitation> = {}): Partial<Invitation> => ({
  id: INVITATION_ID,
  token: TOKEN,
  email: 'invitee@example.com',
  role: WorkspaceMemberRole.MEMBER,
  workspaceId: WORKSPACE_ID,
  teamId: null,
  canvasId: null,
  invitedBy: INVITER_ID,
  acceptedAt: null,
  expiresAt: new Date(Date.now() + 7 * 24 * 3600_000),
  createdAt: new Date(),
  workspace: { id: WORKSPACE_ID, name: 'Test WS' } as any,
  team: null,
  canvas: null,
  inviter: mockInviterUser() as any,
  ...overrides,
});

// ─── test suite ────────────────────────────────────────────────────────
describe('InvitationService', () => {
  let service: InvitationService;
  let invitationRepo: jest.Mocked<Repository<Invitation>>;
  let workspaceRepo: jest.Mocked<Repository<Workspace>>;
  let workspaceMemberRepo: jest.Mocked<Repository<WorkspaceMember>>;
  let teamRepo: jest.Mocked<Repository<Team>>;
  let teamMemberRepo: jest.Mocked<Repository<TeamMember>>;
  let canvasRepo: jest.Mocked<Repository<Canvas>>;
  let canvasPermissionRepo: jest.Mocked<Repository<CanvasPermission>>;
  let userRepo: jest.Mocked<Repository<User>>;
  let permissionService: jest.Mocked<PermissionService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationService,
        { provide: getRepositoryToken(Invitation), useFactory: mockRepository },
        { provide: getRepositoryToken(Workspace), useFactory: mockRepository },
        { provide: getRepositoryToken(WorkspaceMember), useFactory: mockRepository },
        { provide: getRepositoryToken(Team), useFactory: mockRepository },
        { provide: getRepositoryToken(TeamMember), useFactory: mockRepository },
        { provide: getRepositoryToken(Canvas), useFactory: mockRepository },
        { provide: getRepositoryToken(CanvasPermission), useFactory: mockRepository },
        { provide: getRepositoryToken(User), useFactory: mockRepository },
        {
          provide: PermissionService,
          useValue: {
            checkCanvasPermission: jest.fn(),
            checkWorkspacePermission: jest.fn(),
            checkTeamPermission: jest.fn(),
          },
        },
        {
          provide: EventEmitter2,
          useValue: {
            emit: jest.fn(),
            emitAsync: jest.fn(),
            on: jest.fn(),
            removeListener: jest.fn(),
            off: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(InvitationService);
    invitationRepo = module.get(getRepositoryToken(Invitation));
    workspaceRepo = module.get(getRepositoryToken(Workspace));
    workspaceMemberRepo = module.get(getRepositoryToken(WorkspaceMember));
    teamRepo = module.get(getRepositoryToken(Team));
    teamMemberRepo = module.get(getRepositoryToken(TeamMember));
    canvasRepo = module.get(getRepositoryToken(Canvas));
    canvasPermissionRepo = module.get(getRepositoryToken(CanvasPermission));
    userRepo = module.get(getRepositoryToken(User));
    permissionService = module.get(PermissionService);

    jest.clearAllMocks();
  });

  // ── 1. createInvitation ──────────────────────────────────────────────
  describe('createInvitation (workspace type)', () => {
    it('should validate resource, check duplicates, generate token, and save with 7-day expiry', async () => {
      // workspace exists
      workspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID } as any);
      // inviter has admin permission
      permissionService.checkWorkspacePermission.mockResolvedValue(true);
      // no existing pending invitation
      invitationRepo.findOne.mockResolvedValue(null);
      // create & save
      const created = mockInvitation();
      invitationRepo.create.mockReturnValue(created as any);
      invitationRepo.save.mockResolvedValue(created as any);
      // formatInvitationResponse needs inviter user
      userRepo.findOne.mockResolvedValue(mockInviterUser() as any);

      const result = await service.createInvitation(
        {
          email: 'invitee@example.com',
          type: InvitationType.WORKSPACE,
          workspaceId: WORKSPACE_ID,
          workspaceRole: WorkspaceMemberRole.MEMBER,
        },
        INVITER_ID,
      );

      // workspace was looked up
      expect(workspaceRepo.findOne).toHaveBeenCalledWith({
        where: { id: WORKSPACE_ID },
      });
      // permission was checked
      expect(permissionService.checkWorkspacePermission).toHaveBeenCalledWith(
        INVITER_ID,
        WORKSPACE_ID,
        WorkspaceMemberRole.ADMIN,
      );
      // invitation was created with the right shape
      expect(invitationRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'invitee@example.com',
          role: WorkspaceMemberRole.MEMBER,
          workspaceId: WORKSPACE_ID,
          invitedBy: INVITER_ID,
        }),
      );
      // token is a 64-char hex string (crypto.randomBytes(32).toString('hex'))
      const createArg = invitationRepo.create.mock.calls[0][0] as any;
      expect(typeof createArg.token).toBe('string');
      expect(createArg.token).toHaveLength(64);
      // expiresAt is roughly 7 days from now
      const diffMs = createArg.expiresAt.getTime() - Date.now();
      expect(diffMs).toBeGreaterThan(6 * 24 * 3600_000);
      expect(diffMs).toBeLessThanOrEqual(7 * 24 * 3600_000 + 5000);
      // saved
      expect(invitationRepo.save).toHaveBeenCalled();
      // returns formatted response
      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('token');
      expect(result.email).toBe('invitee@example.com');
    });

    it('should throw ConflictException when a pending invitation already exists', async () => {
      workspaceRepo.findOne.mockResolvedValue({ id: WORKSPACE_ID } as any);
      permissionService.checkWorkspacePermission.mockResolvedValue(true);
      // existing non-expired pending invitation
      invitationRepo.findOne.mockResolvedValue(mockInvitation() as any);

      await expect(
        service.createInvitation(
          {
            email: 'invitee@example.com',
            type: InvitationType.WORKSPACE,
            workspaceId: WORKSPACE_ID,
            workspaceRole: WorkspaceMemberRole.MEMBER,
          },
          INVITER_ID,
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ── 2. getPendingInvitations ─────────────────────────────────────────
  describe('getPendingInvitations', () => {
    it('should look up user, query pending invitations, and return non-expired items', async () => {
      const user = mockUser();
      userRepo.findOne.mockResolvedValue(user as any);

      const validInv = mockInvitation();
      const expiredInv = mockInvitation({
        id: 'expired-inv',
        expiresAt: new Date(Date.now() - 3600_000),
      });

      const qb = chainableQb([validInv, expiredInv]);
      invitationRepo.createQueryBuilder.mockReturnValue(qb as any);

      const result = await service.getPendingInvitations(INVITEE_ID);

      // user was looked up
      expect(userRepo.findOne).toHaveBeenCalledWith({ where: { id: INVITEE_ID } });
      // query builder was used with correct alias
      expect(invitationRepo.createQueryBuilder).toHaveBeenCalledWith('invitation');
      // joins were called
      expect(qb.leftJoinAndSelect).toHaveBeenCalledTimes(4);
      // where clause filters by email
      expect(qb.where).toHaveBeenCalledWith('invitation.email = :email', {
        email: 'invitee@example.com',
      });
      // expired invitation is filtered out
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should throw NotFoundException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.getPendingInvitations('no-such-user')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ── 3. acceptInvitation ──────────────────────────────────────────────
  describe('acceptInvitation', () => {
    it('should find invitation by token, create WorkspaceMember, and mark accepted', async () => {
      const inv = mockInvitation();
      invitationRepo.findOne.mockResolvedValue(inv as any);
      // not already a workspace member
      workspaceMemberRepo.findOne.mockResolvedValue(null);
      // create & save member
      const newMember = { workspaceId: WORKSPACE_ID, userId: INVITEE_ID } as any;
      workspaceMemberRepo.create.mockReturnValue(newMember);
      workspaceMemberRepo.save.mockResolvedValue(newMember);
      // save accepted invitation
      invitationRepo.save.mockResolvedValue({ ...inv, acceptedAt: new Date() } as any);

      const result = await service.acceptInvitation(TOKEN, INVITEE_ID);

      // invitation was looked up by token with relations
      expect(invitationRepo.findOne).toHaveBeenCalledWith({
        where: { token: TOKEN },
        relations: ['workspace', 'team', 'canvas'],
      });
      // workspace member was created
      expect(workspaceMemberRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: WORKSPACE_ID,
          userId: INVITEE_ID,
          role: WorkspaceMemberRole.MEMBER,
          invitedBy: INVITER_ID,
        }),
      );
      expect(workspaceMemberRepo.save).toHaveBeenCalled();
      // invitation was marked accepted (acceptedAt set)
      expect(invitationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ acceptedAt: expect.any(Date) }),
      );
      // returns correct response
      expect(result.type).toBe(InvitationType.WORKSPACE);
      expect(result.resourceId).toBe(WORKSPACE_ID);
      expect(result.role).toBe(WorkspaceMemberRole.MEMBER);
    });

    it('should throw NotFoundException for unknown token', async () => {
      invitationRepo.findOne.mockResolvedValue(null);

      await expect(service.acceptInvitation('bad-token', INVITEE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException for already-accepted invitation', async () => {
      const inv = mockInvitation({ acceptedAt: new Date() });
      invitationRepo.findOne.mockResolvedValue(inv as any);

      await expect(service.acceptInvitation(TOKEN, INVITEE_ID)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ── 4. declineInvitation ─────────────────────────────────────────────
  describe('declineInvitation', () => {
    it('should find invitation, validate user email, and remove it', async () => {
      const inv = mockInvitation();
      invitationRepo.findOne.mockResolvedValue(inv as any);
      userRepo.findOne.mockResolvedValue(mockUser() as any);
      invitationRepo.remove.mockResolvedValue(inv as any);

      await service.declineInvitation(TOKEN, INVITEE_ID);

      expect(invitationRepo.findOne).toHaveBeenCalledWith({ where: { token: TOKEN } });
      expect(userRepo.findOne).toHaveBeenCalledWith({ where: { id: INVITEE_ID } });
      expect(invitationRepo.remove).toHaveBeenCalledWith(inv);
    });

    it('should throw ForbiddenException when user email does not match', async () => {
      const inv = mockInvitation();
      invitationRepo.findOne.mockResolvedValue(inv as any);
      userRepo.findOne.mockResolvedValue(mockUser({ email: 'other@example.com' }) as any);

      await expect(service.declineInvitation(TOKEN, INVITEE_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ── 5. cancelInvitation ──────────────────────────────────────────────
  describe('cancelInvitation', () => {
    it('should verify inviter ownership and remove non-accepted invitation', async () => {
      const inv = mockInvitation();
      invitationRepo.findOne.mockResolvedValue(inv as any);
      invitationRepo.remove.mockResolvedValue(inv as any);

      await service.cancelInvitation(INVITATION_ID, INVITER_ID);

      expect(invitationRepo.findOne).toHaveBeenCalledWith({
        where: { id: INVITATION_ID },
      });
      expect(invitationRepo.remove).toHaveBeenCalledWith(inv);
    });

    it('should throw ForbiddenException when caller is not the inviter', async () => {
      const inv = mockInvitation();
      invitationRepo.findOne.mockResolvedValue(inv as any);

      await expect(service.cancelInvitation(INVITATION_ID, 'someone-else')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw BadRequestException for already-accepted invitation', async () => {
      const inv = mockInvitation({ acceptedAt: new Date() });
      invitationRepo.findOne.mockResolvedValue(inv as any);

      await expect(service.cancelInvitation(INVITATION_ID, INVITER_ID)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
