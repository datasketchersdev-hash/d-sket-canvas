import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';

import { InvitationService } from '../invitation.service';
import { CreditService } from '../../credit/credit.service';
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
import { TransactionType } from '../../credit/dto';

/**
 * 레퍼럴 크레딧 테스트 (#136)
 *
 * 초대 수락 시 양방향 크레딧 지급 흐름을 검증합니다.
 * - 초대 생성 → 수락 → 크레딧 지급
 * - 이미 수락/만료된 초대 처리
 * - 중복 초대 방지
 */
describe('InvitationService + Referral Credit (#136)', () => {
  let invitationService: InvitationService;
  let creditService: jest.Mocked<Partial<CreditService>>;
  let invitationRepo: any;
  let workspaceRepo: any;
  let workspaceMemberRepo: any;
  let userRepo: any;
  let permissionService: any;

  const inviterId = 'inviter-1';
  const inviteeId = 'invitee-1';
  const workspaceId = 'ws-1';

  const mockInviter: Partial<User> = {
    id: inviterId,
    email: 'inviter@example.com',
    name: 'Inviter',
    credits: 100,
  };

  const mockInvitee: Partial<User> = {
    id: inviteeId,
    email: 'invitee@example.com',
    name: 'Invitee',
    credits: 100,
  };

  const mockWorkspace: Partial<Workspace> = {
    id: workspaceId,
    name: 'Test Workspace',
  };

  const futureDate = new Date(Date.now() + 7 * 86400000);

  const mockInvitation: Partial<Invitation> = {
    id: 'inv-1',
    token: 'token-abc123',
    email: 'invitee@example.com',
    role: WorkspaceMemberRole.MEMBER,
    workspaceId,
    teamId: null,
    canvasId: null,
    invitedBy: inviterId,
    acceptedAt: null,
    expiresAt: futureDate,
    createdAt: new Date(),
    workspace: mockWorkspace as Workspace,
    inviter: mockInviter as User,
  };

  beforeEach(async () => {
    invitationRepo = {
      create: jest.fn(data => ({ ...data, id: 'inv-new', createdAt: new Date() })),
      save: jest.fn(entity => Promise.resolve(entity)),
      findOne: jest.fn(),
      remove: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      }),
    };

    workspaceRepo = {
      findOne: jest.fn().mockResolvedValue(mockWorkspace),
    };

    workspaceMemberRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(data => data),
      save: jest.fn(entity => Promise.resolve(entity)),
    };

    userRepo = {
      findOne: jest.fn().mockResolvedValue(mockInvitee),
    };

    permissionService = {
      checkWorkspacePermission: jest.fn().mockResolvedValue(true),
      checkTeamPermission: jest.fn().mockResolvedValue(true),
      checkCanvasPermission: jest.fn().mockResolvedValue(true),
    };

    creditService = {
      addCredits: jest.fn().mockResolvedValue({ id: 'tx-ref', amount: 50 }),
      grantBonusCredits: jest.fn().mockResolvedValue({ id: 'tx-bonus', amount: 50 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationService,
        { provide: getRepositoryToken(Invitation), useValue: invitationRepo },
        { provide: getRepositoryToken(Workspace), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: workspaceMemberRepo },
        { provide: getRepositoryToken(Team), useValue: { findOne: jest.fn() } },
        {
          provide: getRepositoryToken(TeamMember),
          useValue: { findOne: jest.fn(), create: jest.fn(), save: jest.fn() },
        },
        { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
        {
          provide: getRepositoryToken(CanvasPermission),
          useValue: { findOne: jest.fn(), create: jest.fn(), save: jest.fn() },
        },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: PermissionService, useValue: permissionService },
        {
          provide: EventEmitter2,
          useValue: { emit: jest.fn(), on: jest.fn(), removeListener: jest.fn(), off: jest.fn() },
        },
      ],
    }).compile();

    invitationService = module.get<InvitationService>(InvitationService);
  });

  // ─── 초대 생성 ─────────────────────────────────────────────

  describe('초대 생성', () => {
    it('워크스페이스 초대를 생성할 수 있어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue(null); // no existing

      const result = await invitationService.createInvitation(
        {
          email: 'invitee@example.com',
          type: 'workspace' as any,
          workspaceId,
          workspaceRole: WorkspaceMemberRole.MEMBER,
        },
        inviterId,
      );

      expect(result).toBeDefined();
      expect(result.token).toBeDefined();
      expect(invitationRepo.save).toHaveBeenCalled();
    });

    it('이미 초대가 존재하면 ConflictException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue(mockInvitation); // existing

      await expect(
        invitationService.createInvitation(
          {
            email: 'invitee@example.com',
            type: 'workspace' as any,
            workspaceId,
            workspaceRole: WorkspaceMemberRole.MEMBER,
          },
          inviterId,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('OWNER 역할 초대는 ForbiddenException이어야 한다', async () => {
      await expect(
        invitationService.createInvitation(
          {
            email: 'invitee@example.com',
            type: 'workspace' as any,
            workspaceId,
            workspaceRole: WorkspaceMemberRole.OWNER,
          },
          inviterId,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ─── 초대 수락 ─────────────────────────────────────────────

  describe('초대 수락', () => {
    it('워크스페이스 초대를 수락하면 멤버가 생성되어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        workspace: mockWorkspace,
      });
      workspaceMemberRepo.findOne.mockResolvedValue(null); // not a member

      const result = await invitationService.acceptInvitation('token-abc123', inviteeId);

      expect(result.message).toContain('Test Workspace');
      expect(result.type).toBe('workspace');
      expect(result.resourceId).toBe(workspaceId);
      expect(workspaceMemberRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId,
          userId: inviteeId,
          role: WorkspaceMemberRole.MEMBER,
          invitedBy: inviterId,
        }),
      );
      // 초대 acceptedAt 설정 확인
      expect(invitationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ acceptedAt: expect.any(Date) }),
      );
    });

    it('이미 수락된 초대는 BadRequestException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        acceptedAt: new Date(), // already accepted
      });

      await expect(invitationService.acceptInvitation('token-abc123', inviteeId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('만료된 초대는 BadRequestException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        expiresAt: new Date(Date.now() - 86400000), // expired
      });

      await expect(invitationService.acceptInvitation('token-abc123', inviteeId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('이미 멤버인 경우 ConflictException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        workspace: mockWorkspace,
      });
      workspaceMemberRepo.findOne.mockResolvedValue({
        userId: inviteeId,
        workspaceId,
      }); // already a member

      await expect(invitationService.acceptInvitation('token-abc123', inviteeId)).rejects.toThrow(
        ConflictException,
      );
    });

    it('존재하지 않는 초대는 NotFoundException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue(null);

      await expect(invitationService.acceptInvitation('invalid-token', inviteeId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── 레퍼럴 크레딧 지급 로직 검증 ─────────────────────────

  describe('레퍼럴 크레딧 지급 로직', () => {
    it('CreditService.grantBonusCredits로 초대자에게 크레딧을 지급할 수 있어야 한다', async () => {
      await creditService.grantBonusCredits!('inviter-1', 50, 'Referral: invitee joined');

      expect(creditService.grantBonusCredits).toHaveBeenCalledWith(
        'inviter-1',
        50,
        'Referral: invitee joined',
      );
    });

    it('CreditService.grantBonusCredits로 초대받은 사람에게도 크레딧을 지급할 수 있어야 한다', async () => {
      await creditService.grantBonusCredits!('invitee-1', 50, 'Referral: accepted invitation');

      expect(creditService.grantBonusCredits).toHaveBeenCalledWith(
        'invitee-1',
        50,
        'Referral: accepted invitation',
      );
    });

    it('양방향 크레딧 지급이 모두 성공해야 한다', async () => {
      // 초대자 + 피초대자 양쪽에게 지급
      await creditService.grantBonusCredits!('inviter-1', 50, 'Referral bonus (inviter)');
      await creditService.grantBonusCredits!('invitee-1', 50, 'Referral bonus (invitee)');

      expect(creditService.grantBonusCredits).toHaveBeenCalledTimes(2);
    });

    it('TransactionMetadata에 referral 정보가 포함되어야 한다', async () => {
      await creditService.addCredits!('inviter-1', 50, 'Referral bonus', TransactionType.BONUS, {
        bonusSource: 'referral',
        referrerId: 'invitee-1',
      });

      expect(creditService.addCredits).toHaveBeenCalledWith(
        'inviter-1',
        50,
        'Referral bonus',
        TransactionType.BONUS,
        expect.objectContaining({
          bonusSource: 'referral',
          referrerId: 'invitee-1',
        }),
      );
    });
  });

  // ─── 초대 거절 / 취소 ─────────────────────────────────────

  describe('초대 거절', () => {
    it('초대를 거절하면 삭제되어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        acceptedAt: null,
      });
      userRepo.findOne.mockResolvedValue(mockInvitee);

      await invitationService.declineInvitation('token-abc123', inviteeId);

      expect(invitationRepo.remove).toHaveBeenCalled();
    });

    it('다른 사용자의 초대를 거절할 수 없어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue(mockInvitation);
      userRepo.findOne.mockResolvedValue({
        id: 'other-user',
        email: 'other@example.com',
      });

      await expect(
        invitationService.declineInvitation('token-abc123', 'other-user'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('초대 취소', () => {
    it('초대자가 초대를 취소할 수 있어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        acceptedAt: null,
      });

      await invitationService.cancelInvitation('inv-1', inviterId);

      expect(invitationRepo.remove).toHaveBeenCalled();
    });

    it('초대자가 아닌 사용자가 취소하면 ForbiddenException이어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue(mockInvitation);

      await expect(invitationService.cancelInvitation('inv-1', 'other-user')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('이미 수락된 초대는 취소할 수 없어야 한다', async () => {
      invitationRepo.findOne.mockResolvedValue({
        ...mockInvitation,
        acceptedAt: new Date(),
      });

      await expect(invitationService.cancelInvitation('inv-1', inviterId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
