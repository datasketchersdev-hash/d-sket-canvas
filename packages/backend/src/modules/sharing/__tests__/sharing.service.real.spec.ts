import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { SharingService } from '../sharing.service';
import {
  Canvas,
  ShareLink,
  ShareLinkRole,
  CanvasPermission,
  CanvasPermissionRole,
  User,
  Team,
} from '../../../entities';
import { PermissionService } from '../../permission';
import { ConfigService } from '@nestjs/config';
import { BusinessException, ErrorCode } from '../../../common/errors';

// Mock bcrypt — safe to mock entirely (not used by NestJS internals)
jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  compare: jest.fn().mockResolvedValue(true),
}));

// DO NOT jest.mock('crypto') — NestJS internals need it.
// Instead spy on randomBytes in individual tests.

describe('SharingService (real class)', () => {
  let service: SharingService;

  const mockCanvasRepo = { findOne: jest.fn() };
  const mockQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const mockShareLinkRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((d: any) => ({ id: 'sl-1', useCount: 0, ...d })),
    save: jest.fn(async (e: any) => e),
    createQueryBuilder: jest.fn().mockReturnValue(mockQb),
  };
  const mockPermissionRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((d: any) => ({ id: 'p-1', ...d })),
    save: jest.fn(async (e: any) => e),
    remove: jest.fn(),
    delete: jest.fn(),
  };
  const mockUserRepo = { findOne: jest.fn() };
  const mockTeamRepo = { findOne: jest.fn() };

  const mockPermissionService = {
    checkCanvasPermission: jest.fn().mockResolvedValue(true),
    getEffectivePermissions: jest
      .fn()
      .mockResolvedValue({ canManagePermissions: true, canShare: true }),
  };

  const mockConfigService = {
    get: jest.fn((k: string, f): any => {
      if (k === 'APP_URL') return 'https://test.io';
      if (k === 'security.bcryptRounds') return 10;
      return f ?? null;
    }),
  };

  // Test data
  const userId = 'user-1';
  const canvasId = 'canvas-1';
  const linkId = 'sl-1';
  const token = 'a'.repeat(64); // 32-byte hex

  const mockCanvas = {
    id: canvasId,
    name: 'Test Canvas',
    description: 'desc',
    nodes: [{ id: 'n1' }],
    edges: [{ id: 'e1' }],
    owner: { id: userId, name: 'Owner', email: 'owner@test.io', avatar: null },
  };

  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const mockLink: any = {
    id: linkId,
    canvasId,
    token,
    role: ShareLinkRole.VIEWER,
    passwordHash: null,
    maxUses: null,
    useCount: 0,
    expiresAt: futureDate,
    isActive: true,
    createdBy: userId,
    createdAt: new Date(),
    creator: { id: userId, name: 'Owner' },
    canvas: mockCanvas,
  };

  let randomBytesSpy: jest.SpyInstance;

  beforeEach(async () => {
    jest.clearAllMocks();

    // Spy on crypto.randomBytes to return deterministic value
    const crypto = require('crypto');
    randomBytesSpy = jest.spyOn(crypto, 'randomBytes').mockReturnValue(Buffer.alloc(32, 0xab));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SharingService,
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: getRepositoryToken(ShareLink), useValue: mockShareLinkRepo },
        { provide: getRepositoryToken(CanvasPermission), useValue: mockPermissionRepo },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(Team), useValue: mockTeamRepo },
        { provide: PermissionService, useValue: mockPermissionService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<SharingService>(SharingService);
  });

  afterEach(() => {
    randomBytesSpy.mockRestore();
  });

  // ─── createShareLink ───────────────────────────────────────

  describe('createShareLink', () => {
    it('should generate token, hash password, and return ShareLinkResponseDto', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

      const bcrypt = require('bcrypt');
      bcrypt.hash.mockResolvedValue('hashed-pw');

      const result = await service.createShareLink(
        canvasId,
        { role: ShareLinkRole.VIEWER, password: 'secret', expiresIn: 3600 },
        userId,
      );

      // token generated from mocked randomBytes
      expect(randomBytesSpy).toHaveBeenCalledWith(32);
      expect(bcrypt.hash).toHaveBeenCalledWith('secret', 10);
      expect(mockShareLinkRepo.create).toHaveBeenCalled();
      expect(mockShareLinkRepo.save).toHaveBeenCalled();
      expect(result).toHaveProperty('url');
      expect(result.url).toContain('https://test.io/share/');
      expect(result.isPasswordProtected).toBe(true);
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);

      await expect(
        service.createShareLink(canvasId, { role: ShareLinkRole.VIEWER }, userId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user lacks permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(
        service.createShareLink(canvasId, { role: ShareLinkRole.VIEWER }, userId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ─── listShareLinks ────────────────────────────────────────

  describe('listShareLinks', () => {
    it('should return active links for the canvas', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);
      mockShareLinkRepo.find.mockResolvedValue([mockLink]);

      const result = await service.listShareLinks(canvasId, userId);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(linkId);
    });

    it('should throw ForbiddenException when user has no permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(service.listShareLinks(canvasId, userId)).rejects.toThrow(ForbiddenException);
    });
  });

  // ─── revokeShareLink ───────────────────────────────────────

  describe('revokeShareLink', () => {
    it('should allow creator to revoke link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, createdBy: userId });

      await service.revokeShareLink(canvasId, linkId, userId);

      expect(mockShareLinkRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
      );
    });

    it('should throw NotFoundException when link does not exist', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue(null);

      await expect(service.revokeShareLink(canvasId, linkId, userId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException for non-creator without owner role', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, createdBy: 'other-user' });
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(service.revokeShareLink(canvasId, linkId, userId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ─── getShareViewer ────────────────────────────────────────

  describe('getShareViewer', () => {
    it('should return canvas data and increment useCount', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, useCount: 3 });

      const result = await service.getShareViewer(token);

      expect(result.canvasId).toBe(canvasId);
      expect(result.title).toBe('Test Canvas');
      expect(result.nodes).toEqual([{ id: 'n1' }]);
      expect(result.edges).toEqual([{ id: 'e1' }]);
      expect(result.role).toBe(ShareLinkRole.VIEWER);
      // useCount incremented atomically via createQueryBuilder
      expect(mockShareLinkRepo.createQueryBuilder).toHaveBeenCalled();
      expect(mockQb.execute).toHaveBeenCalled();
    });

    it('should throw BusinessException SHARE_LINK_REVOKED for inactive link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, isActive: false });

      await expect(service.getShareViewer(token)).rejects.toThrow(BusinessException);
      try {
        await service.getShareViewer(token);
      } catch (err) {
        expect((err as BusinessException).errorCode).toBe(ErrorCode.SHARE_LINK_REVOKED);
      }
    });

    it('should throw BusinessException SHARE_LINK_EXPIRED for expired link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({
        ...mockLink,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.getShareViewer(token)).rejects.toThrow(BusinessException);
      try {
        await service.getShareViewer(token);
      } catch (err) {
        expect((err as BusinessException).errorCode).toBe(ErrorCode.SHARE_LINK_EXPIRED);
      }
    });

    it('should throw BusinessException SHARE_LINK_PASSWORD_REQUIRED for password-protected link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, passwordHash: 'hashed' });

      await expect(service.getShareViewer(token)).rejects.toThrow(BusinessException);
      try {
        await service.getShareViewer(token);
      } catch (err) {
        expect((err as BusinessException).errorCode).toBe(ErrorCode.SHARE_LINK_PASSWORD_REQUIRED);
      }
    });
  });

  // ─── accessShareLink ───────────────────────────────────────

  describe('accessShareLink', () => {
    it('should return requiresPassword:true for password-protected link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink, passwordHash: 'hashed' });

      const result = await service.accessShareLink(token);

      expect(result.requiresPassword).toBe(true);
      // should NOT increment useCount for password-protected links
      expect(mockShareLinkRepo.save).not.toHaveBeenCalled();
    });

    it('should return canvas info for non-password link', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...mockLink });
      mockQb.execute.mockResolvedValue({ affected: 1 });

      const result = await service.accessShareLink(token);

      expect(result.requiresPassword).toBe(false);
      expect(result.canvas).toBeDefined();
      expect(result.canvas!.id).toBe(canvasId);
      expect(mockShareLinkRepo.createQueryBuilder).toHaveBeenCalled();
    });

    it('should throw NotFoundException for invalid token', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue(null);

      await expect(service.accessShareLink('bad-token')).rejects.toThrow(NotFoundException);
    });
  });

  // ─── listPermissions ───────────────────────────────────────

  describe('listPermissions', () => {
    it('should return permissions with owner info', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);
      mockPermissionRepo.find.mockResolvedValue([
        {
          id: 'p-1',
          canvasId,
          userId,
          teamId: null,
          role: CanvasPermissionRole.EDITOR,
          grantedAt: new Date(),
          expiresAt: null,
          user: { id: userId, name: 'Owner', email: 'owner@test.io', avatar: null },
          team: null,
          grantedBy: userId,
          granter: { id: userId, name: 'Owner' },
        },
      ]);

      const result = await service.listPermissions(canvasId, userId);

      expect(result.owner).toBeDefined();
      expect(result.owner.id).toBe(userId);
      expect(result.permissions).toHaveLength(1);
      expect(result.permissions[0].role).toBe(CanvasPermissionRole.EDITOR);
    });
  });

  // ─── addPermission ─────────────────────────────────────────

  describe('addPermission', () => {
    it('should create a new permission for a user', async () => {
      const targetUserId = 'user-2';
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
        canShare: true,
      });
      mockPermissionRepo.findOne
        .mockResolvedValueOnce(null) // no existing perm
        .mockResolvedValueOnce({
          // reload after save
          id: 'p-1',
          canvasId,
          userId: targetUserId,
          teamId: null,
          role: CanvasPermissionRole.EDITOR,
          grantedAt: new Date(),
          expiresAt: null,
          user: { id: targetUserId, name: 'Other', email: 'other@test.io', avatar: null },
          team: null,
          grantedBy: userId,
          granter: { id: userId, name: 'Owner' },
        });

      const result = await service.addPermission(
        canvasId,
        { userId: targetUserId, role: CanvasPermissionRole.EDITOR },
        userId,
      );

      expect(result.userId).toBe(targetUserId);
      expect(result.role).toBe(CanvasPermissionRole.EDITOR);
      expect(mockPermissionRepo.create).toHaveBeenCalled();
      expect(mockPermissionRepo.save).toHaveBeenCalled();
    });

    it('should throw BadRequestException when user already has permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
        canShare: true,
      });
      mockPermissionRepo.findOne.mockResolvedValueOnce({ id: 'existing' }); // duplicate

      const { BadRequestException } = require('@nestjs/common');
      await expect(
        service.addPermission(
          canvasId,
          { userId: 'user-2', role: CanvasPermissionRole.EDITOR },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── removePermission ──────────────────────────────────────

  describe('removePermission', () => {
    it('should remove an existing permission', async () => {
      mockPermissionRepo.findOne.mockResolvedValue({
        id: 'p-1',
        canvasId,
        userId: 'user-2',
      });
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });

      await service.removePermission(canvasId, 'p-1', userId);

      expect(mockPermissionRepo.remove).toHaveBeenCalled();
    });

    it('should allow self-removal even without manage permission', async () => {
      mockPermissionRepo.findOne.mockResolvedValue({
        id: 'p-1',
        canvasId,
        userId, // same as remover
      });
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: false,
      });

      await service.removePermission(canvasId, 'p-1', userId);

      expect(mockPermissionRepo.remove).toHaveBeenCalled();
    });
  });
});
