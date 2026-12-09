import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CacheService } from '../../common/cache';
import { SyncService } from '../sync.service';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasHistory } from '../../entities/canvas-history.entity';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { PermissionService } from '../../modules/permission/permission.service';
import { RedisConfigService } from '../../common/config/redis.config';
import { OTService } from '../ot.service';
import { OgImageService } from '../../modules/og-image/og-image.service';

/**
 * SyncService.checkCanvasAccess — RBAC tests (#1075)
 *
 * Verifies that shared (non-owner, non-public) canvases are correctly
 * accessible when the user has an explicit CanvasPermission record.
 */
describe('SyncService.checkCanvasAccess (#1075)', () => {
  let service: SyncService;

  const OWNER = 'user-owner';
  const SHARED_USER = 'user-shared';
  const OTHER = 'user-other';
  const CANVAS_ID = 'canvas-1';

  const makeCanvas = (o: Partial<Canvas> = {}) =>
    ({
      id: CANVAS_ID,
      ownerId: OWNER,
      isPublic: false,
      name: 'Test Canvas',
      nodes: [],
      edges: [],
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: {},
      ...o,
    }) as Canvas;

  const mockCanvasRepo = { findOne: jest.fn() };
  const mockHistoryRepo = {};
  const mockPermissionService = {
    checkCanvasPermission: jest.fn(),
  };
  const mockRedisConfigService = {
    getClient: jest.fn().mockReturnValue({
      get: jest.fn(),
      set: jest.fn(),
      setex: jest.fn(),
      del: jest.fn(),
      pipeline: jest.fn().mockReturnValue({ exec: jest.fn() }),
    }),
  };
  const mockOtService = {};
  const mockOgImageService = {};

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SyncService,
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: CacheService, useValue: {} },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: getRepositoryToken(CanvasHistory), useValue: mockHistoryRepo },
        { provide: PermissionService, useValue: mockPermissionService },
        { provide: RedisConfigService, useValue: mockRedisConfigService },
        { provide: OTService, useValue: mockOtService },
        { provide: OgImageService, useValue: mockOgImageService },
      ],
    }).compile();

    service = module.get<SyncService>(SyncService);
  });

  it('owner has access without RBAC check', async () => {
    mockCanvasRepo.findOne.mockResolvedValue(makeCanvas());

    const result = await service.checkCanvasAccess(CANVAS_ID, OWNER);

    expect(result.id).toBe(CANVAS_ID);
    expect(mockPermissionService.checkCanvasPermission).not.toHaveBeenCalled();
  });

  it('public canvas accessible to non-owner without RBAC check', async () => {
    mockCanvasRepo.findOne.mockResolvedValue(makeCanvas({ isPublic: true }));

    const result = await service.checkCanvasAccess(CANVAS_ID, OTHER);

    expect(result.id).toBe(CANVAS_ID);
    expect(mockPermissionService.checkCanvasPermission).not.toHaveBeenCalled();
  });

  it('#1075: shared user (VIEWER) can access private canvas', async () => {
    mockCanvasRepo.findOne.mockResolvedValue(makeCanvas());
    mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

    const result = await service.checkCanvasAccess(CANVAS_ID, SHARED_USER);

    expect(result.id).toBe(CANVAS_ID);
    expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
      SHARED_USER,
      CANVAS_ID,
      CanvasPermissionRole.VIEWER,
    );
  });

  it('#1075: non-shared user on private canvas gets ForbiddenException', async () => {
    mockCanvasRepo.findOne.mockResolvedValue(makeCanvas());
    mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

    await expect(service.checkCanvasAccess(CANVAS_ID, OTHER)).rejects.toThrow(ForbiddenException);
    expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
      OTHER,
      CANVAS_ID,
      CanvasPermissionRole.VIEWER,
    );
  });

  it('throws NotFoundException when canvas does not exist', async () => {
    mockCanvasRepo.findOne.mockResolvedValue(null);

    await expect(service.checkCanvasAccess(CANVAS_ID, OWNER)).rejects.toThrow(NotFoundException);
  });
});
