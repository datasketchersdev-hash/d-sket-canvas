import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SharingService } from '../sharing.service';
import {
  Canvas,
  ShareLink,
  CanvasPermission,
  CanvasPermissionRole,
  User,
  Team,
} from '../../../entities';
import { ShareLinkRole } from '../../../entities/share-link.entity';
import { PermissionService } from '../../permission';
import { BusinessException } from '../../../common/errors';

// Mock bcrypt (crypto is NOT mocked to preserve NestJS createHash)
jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  compare: jest.fn(),
}));

import * as crypto from 'crypto';
jest.spyOn(crypto, 'randomBytes').mockImplementation((() => ({
  toString: () => 'mock-token-hex-string',
})) as unknown as typeof crypto.randomBytes);

describe('SharingService', () => {
  let service: SharingService;

  const mockCanvasRepo = {
    findOne: jest.fn(),
  };
  const mockAtomicQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const mockShareLinkRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(mockAtomicQb),
  };
  const mockPermissionRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    remove: jest.fn(),
  };
  const mockUserRepo = { findOne: jest.fn() };
  const mockTeamRepo = { findOne: jest.fn() };
  const mockPermissionService = {
    checkCanvasPermission: jest.fn(),
    getEffectivePermissions: jest.fn(),
  };
  const mockConfigService = {
    get: jest.fn((key: string, defaultVal): unknown => {
      if (key === 'APP_URL') return 'http://localhost:3000';
      if (key === 'security.bcryptRounds') return 10;
      return defaultVal;
    }),
  };

  const mockUserId = 'user-001';
  const mockCanvasId = 'canvas-001';
  const mockLinkId = 'link-001';
  const mockToken = 'mock-token-hex-string';

  const mockCanvas = {
    id: mockCanvasId,
    name: 'Test Canvas',
    description: 'A test canvas',
    nodes: [{ id: 'n1' }],
    edges: [{ id: 'e1' }],
  };

  const mockShareLink = {
    id: mockLinkId,
    canvasId: mockCanvasId,
    token: mockToken,
    role: ShareLinkRole.VIEWER,
    passwordHash: null,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    maxUses: null,
    useCount: 0,
    isActive: true,
    createdBy: mockUserId,
    createdAt: new Date(),
    canvas: mockCanvas,
    creator: { id: mockUserId, name: 'Test User' },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    // Re-apply configService mock after clearAllMocks
    mockConfigService.get.mockImplementation((key: string, defaultVal): unknown => {
      if (key === 'APP_URL') return 'http://localhost:3000';
      if (key === 'security.bcryptRounds') return 10;
      return defaultVal;
    });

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

  // ----------------------------------------------------------------
  // 1. createShareLink
  // ----------------------------------------------------------------
  describe('createShareLink', () => {
    it('should create a share link when user has EDITOR permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);
      mockShareLinkRepo.create.mockReturnValue(mockShareLink);
      mockShareLinkRepo.save.mockResolvedValue(mockShareLink);

      const result = await service.createShareLink(
        mockCanvasId,
        { role: ShareLinkRole.VIEWER },
        mockUserId,
      );

      expect(mockCanvasRepo.findOne).toHaveBeenCalledWith({ where: { id: mockCanvasId } });
      expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
        mockUserId,
        mockCanvasId,
        CanvasPermissionRole.EDITOR,
      );
      expect(mockShareLinkRepo.create).toHaveBeenCalled();
      expect(mockShareLinkRepo.save).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.canvasId).toBe(mockCanvasId);
      expect(result.token).toBe(mockToken);
    });

    it('should throw NotFoundException if canvas does not exist', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);

      await expect(
        service.createShareLink(mockCanvasId, { role: ShareLinkRole.VIEWER }, mockUserId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if user lacks EDITOR permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(
        service.createShareLink(mockCanvasId, { role: ShareLinkRole.VIEWER }, mockUserId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ----------------------------------------------------------------
  // 2. listShareLinks
  // ----------------------------------------------------------------
  describe('listShareLinks', () => {
    it('should return active share links when user has EDITOR permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);
      mockShareLinkRepo.find.mockResolvedValue([mockShareLink]);

      const result = await service.listShareLinks(mockCanvasId, mockUserId);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(mockLinkId);
      expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
        mockUserId,
        mockCanvasId,
        CanvasPermissionRole.EDITOR,
      );
    });

    it('should throw ForbiddenException if user lacks EDITOR permission', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(mockCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(service.listShareLinks(mockCanvasId, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ----------------------------------------------------------------
  // 3. revokeShareLink
  // ----------------------------------------------------------------
  describe('revokeShareLink', () => {
    it('should revoke a link when the creator calls it', async () => {
      const link = { ...mockShareLink, createdBy: mockUserId, isActive: true };
      mockShareLinkRepo.findOne.mockResolvedValue(link);
      mockShareLinkRepo.save.mockResolvedValue({ ...link, isActive: false });

      await service.revokeShareLink(mockCanvasId, mockLinkId, mockUserId);

      expect(mockShareLinkRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
      );
    });

    it('should throw NotFoundException if link does not exist', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue(null);

      await expect(
        service.revokeShareLink(mockCanvasId, 'non-existent', mockUserId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if non-creator without OWNER permission', async () => {
      const otherId = 'other-user';
      const link = { ...mockShareLink, createdBy: mockUserId };
      mockShareLinkRepo.findOne.mockResolvedValue(link);
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      await expect(service.revokeShareLink(mockCanvasId, mockLinkId, otherId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ----------------------------------------------------------------
  // 4. getShareViewer
  // ----------------------------------------------------------------
  describe('getShareViewer', () => {
    it('should return canvas data for a valid, active, non-password link', async () => {
      const link = {
        ...mockShareLink,
        isActive: true,
        passwordHash: null,
        expiresAt: new Date(Date.now() + 86400000),
        useCount: 0,
      };
      mockShareLinkRepo.findOne.mockResolvedValue(link);
      mockAtomicQb.execute.mockResolvedValue({ affected: 1 });

      const result = await service.getShareViewer(mockToken);

      expect(result.canvasId).toBe(mockCanvasId);
      expect(result.title).toBe('Test Canvas');
      expect(result.role).toBe(ShareLinkRole.VIEWER);
      expect(mockShareLinkRepo.createQueryBuilder).toHaveBeenCalled();
      expect(mockAtomicQb.execute).toHaveBeenCalled();
    });

    it('should throw BusinessException (403) when link is revoked', async () => {
      const revokedLink = { ...mockShareLink, isActive: false };
      mockShareLinkRepo.findOne.mockResolvedValue(revokedLink);

      await expect(service.getShareViewer(mockToken)).rejects.toThrow(BusinessException);
    });

    it('should throw BusinessException (410) when link is expired', async () => {
      const expiredLink = {
        ...mockShareLink,
        isActive: true,
        expiresAt: new Date(Date.now() - 86400000),
      };
      mockShareLinkRepo.findOne.mockResolvedValue(expiredLink);

      await expect(service.getShareViewer(mockToken)).rejects.toThrow(BusinessException);
    });

    it('should throw BusinessException (403) when link is password-protected', async () => {
      const protectedLink = {
        ...mockShareLink,
        isActive: true,
        passwordHash: 'some-hash',
        expiresAt: new Date(Date.now() + 86400000),
      };
      mockShareLinkRepo.findOne.mockResolvedValue(protectedLink);

      await expect(service.getShareViewer(mockToken)).rejects.toThrow(BusinessException);
    });
  });

  // ----------------------------------------------------------------
  // 5. accessShareLink
  // ----------------------------------------------------------------
  describe('accessShareLink', () => {
    it('should return requiresPassword:true for password-protected link', async () => {
      const protectedLink = {
        ...mockShareLink,
        isActive: true,
        passwordHash: 'some-hash',
        expiresAt: new Date(Date.now() + 86400000),
        canvas: mockCanvas,
      };
      mockShareLinkRepo.findOne.mockResolvedValue(protectedLink);

      const result = await service.accessShareLink(mockToken);

      expect(result.requiresPassword).toBe(true);
      // Should NOT increment useCount for password-required response
      expect(mockShareLinkRepo.save).not.toHaveBeenCalled();
    });

    it('should return canvas info for non-password link and increment useCount atomically', async () => {
      const link = {
        ...mockShareLink,
        isActive: true,
        passwordHash: null,
        expiresAt: new Date(Date.now() + 86400000),
        useCount: 2,
        canvas: mockCanvas,
      };
      mockShareLinkRepo.findOne.mockResolvedValue(link);
      mockAtomicQb.execute.mockResolvedValue({ affected: 1 });

      const result = await service.accessShareLink(mockToken);

      expect(result.requiresPassword).toBe(false);
      expect(result.canvas).toBeDefined();
      expect(result.canvas!.id).toBe(mockCanvasId);
      expect(mockShareLinkRepo.createQueryBuilder).toHaveBeenCalled();
      expect(mockAtomicQb.execute).toHaveBeenCalled();
    });

    it('should throw NotFoundException for unknown token', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue(null);

      await expect(service.accessShareLink('bad-token')).rejects.toThrow(NotFoundException);
    });
  });
});
