import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SharingService } from '../sharing.service';
import {
  Canvas,
  ShareLink,
  CanvasPermission,
  CanvasPermissionRole,
  User,
  Team,
} from '../../../entities';
import { PermissionService } from '../../permission';

/**
 * #1076/#1077 — Permission events + cache invalidation
 *
 * Verifies that updatePermission and removePermission:
 *   - Call invalidateCanvasPermissionCache (#1077)
 *   - Emit the correct EventEmitter2 events (#1076)
 */
describe('SharingService — permission events (#1076 #1077)', () => {
  let service: SharingService;
  let eventEmitter: EventEmitter2;

  const canvasId = 'canvas-abc';
  const permissionId = 'perm-001';
  const updaterId = 'owner-001';
  const affectedUserId = 'user-viewer';

  const mockPermissionRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const mockPermissionService = {
    getEffectivePermissions: jest.fn(),
    invalidateCanvasPermissionCache: jest.fn().mockResolvedValue(undefined),
  };
  const mockEventEmitter = {
    emit: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SharingService,
        { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
        {
          provide: getRepositoryToken(ShareLink),
          useValue: {
            findOne: jest.fn(),
            find: jest.fn(),
            save: jest.fn(),
            create: jest.fn(),
            createQueryBuilder: jest.fn(),
          },
        },
        { provide: getRepositoryToken(CanvasPermission), useValue: mockPermissionRepo },
        { provide: getRepositoryToken(User), useValue: { findOne: jest.fn() } },
        { provide: getRepositoryToken(Team), useValue: { findOne: jest.fn() } },
        { provide: PermissionService, useValue: mockPermissionService },
        { provide: ConfigService, useValue: { get: jest.fn((k: string, d): unknown => d) } },
        { provide: EventEmitter2, useValue: mockEventEmitter },
      ],
    }).compile();

    service = module.get<SharingService>(SharingService);
    eventEmitter = module.get<EventEmitter2>(EventEmitter2);
  });

  const makePermission = (overrides: Partial<CanvasPermission> = {}): CanvasPermission =>
    ({
      id: permissionId,
      canvasId,
      userId: affectedUserId,
      role: CanvasPermissionRole.VIEWER,
      user: { id: affectedUserId, name: 'Viewer User' },
      team: null,
      granter: { id: updaterId },
      ...overrides,
    }) as unknown as CanvasPermission;

  describe('updatePermission', () => {
    it('#1077: invalidates permission cache for affected user', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(makePermission());
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });
      mockPermissionRepo.save.mockImplementation((p: CanvasPermission) => Promise.resolve(p));

      await service.updatePermission(
        canvasId,
        permissionId,
        { role: CanvasPermissionRole.EDITOR },
        updaterId,
      );

      expect(mockPermissionService.invalidateCanvasPermissionCache).toHaveBeenCalledWith(
        canvasId,
        affectedUserId,
      );
    });

    it('#1076: emits canvas.permission.changed with new role', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(makePermission());
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });
      mockPermissionRepo.save.mockImplementation((p: CanvasPermission) => Promise.resolve(p));

      await service.updatePermission(
        canvasId,
        permissionId,
        { role: CanvasPermissionRole.EDITOR },
        updaterId,
      );

      expect(mockEventEmitter.emit).toHaveBeenCalledWith('canvas.permission.changed', {
        canvasId,
        userId: affectedUserId,
        newRole: CanvasPermissionRole.EDITOR,
      });
    });

    it('skips cache invalidation when userId is null (team permission)', async () => {
      const teamPerm = makePermission({ userId: null as unknown as string });
      mockPermissionRepo.findOne.mockResolvedValue(teamPerm);
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });
      mockPermissionRepo.save.mockImplementation((p: CanvasPermission) => Promise.resolve(p));

      await service.updatePermission(
        canvasId,
        permissionId,
        { role: CanvasPermissionRole.COMMENTER },
        updaterId,
      );

      expect(mockPermissionService.invalidateCanvasPermissionCache).not.toHaveBeenCalled();
      // Event is still emitted (userId may be null) — gateway handles gracefully
      expect(mockEventEmitter.emit).toHaveBeenCalledWith(
        'canvas.permission.changed',
        expect.any(Object),
      );
    });

    it('throws ForbiddenException when OWNER role is requested', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(makePermission());
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });

      await expect(
        service.updatePermission(
          canvasId,
          permissionId,
          { role: CanvasPermissionRole.OWNER },
          updaterId,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPermissionService.invalidateCanvasPermissionCache).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  describe('removePermission', () => {
    it('#1077: invalidates permission cache for revoked user', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(makePermission());
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });
      mockPermissionRepo.remove.mockResolvedValue(undefined);

      await service.removePermission(canvasId, permissionId, updaterId);

      expect(mockPermissionService.invalidateCanvasPermissionCache).toHaveBeenCalledWith(
        canvasId,
        affectedUserId,
      );
    });

    it('#1076: emits canvas.permission.revoked after removal', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(makePermission());
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: true,
      });
      mockPermissionRepo.remove.mockResolvedValue(undefined);

      await service.removePermission(canvasId, permissionId, updaterId);

      expect(mockEventEmitter.emit).toHaveBeenCalledWith('canvas.permission.revoked', {
        canvasId,
        userId: affectedUserId,
      });
    });

    it('allows self-removal even without manage permission', async () => {
      const selfPerm = makePermission({ userId: updaterId });
      mockPermissionRepo.findOne.mockResolvedValue(selfPerm);
      mockPermissionService.getEffectivePermissions.mockResolvedValue({
        canManagePermissions: false,
      });
      mockPermissionRepo.remove.mockResolvedValue(undefined);

      await expect(
        service.removePermission(canvasId, permissionId, updaterId),
      ).resolves.not.toThrow();
      expect(mockPermissionService.invalidateCanvasPermissionCache).toHaveBeenCalledWith(
        canvasId,
        updaterId,
      );
    });

    it('throws NotFoundException when permission does not exist', async () => {
      mockPermissionRepo.findOne.mockResolvedValue(null);

      await expect(service.removePermission(canvasId, permissionId, updaterId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
