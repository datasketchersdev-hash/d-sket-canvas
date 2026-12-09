import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasHistory } from '../../entities/canvas-history.entity';
import { CacheService } from '../../common/cache';
import { RedisConfigService } from '../../common/config/redis.config';
import { Operation } from '../../gateways/dto';
import { PermissionService } from '../../modules/permission/permission.service';
import { OgImageService } from '../../modules/og-image/og-image.service';
import { OTService } from '../ot.service';
import { SyncService } from '../sync.service';

describe('SyncService operation persistence and reconnection', () => {
  const operation: Operation = {
    id: 'move', target: 'node1', type: 'node:move', data: { x: 4, y: 8 }, timestamp: 10,
  };
  const redis = {
    set: jest.fn(), zrangebyscore: jest.fn(), zadd: jest.fn(), zcard: jest.fn(),
    expire: jest.fn(), eval: jest.fn(),
  };
  const query = {
    update: jest.fn().mockReturnThis(), set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(), execute: jest.fn(),
  };
  const canvasRepo = { findOne: jest.fn(), createQueryBuilder: () => query };
  const events = { emit: jest.fn() };
  let service: SyncService;

  beforeEach(async () => {
    jest.clearAllMocks();
    canvasRepo.findOne.mockResolvedValue({
      id: 'c', ownerId: 'owner', name: 'Work', version: 3, updatedAt: new Date(0),
      nodes: [{ id: 'node1', x: 0, y: 0 }], edges: [], viewport: {}, settings: {},
    });
    redis.set.mockResolvedValue('OK');
    redis.zrangebyscore.mockResolvedValue([]);
    query.execute.mockResolvedValue({ affected: 1 });
    const module = await Test.createTestingModule({
      providers: [
        SyncService, OTService,
        { provide: getRepositoryToken(Canvas), useValue: canvasRepo },
        { provide: getRepositoryToken(CanvasHistory), useValue: {} },
        { provide: EventEmitter2, useValue: events },
        { provide: CacheService, useValue: { invalidateCanvas: jest.fn() } },
        { provide: RedisConfigService, useValue: { getClient: () => redis } },
        { provide: PermissionService, useValue: {} },
        { provide: OgImageService, useValue: { scheduleRegeneration: jest.fn() } },
      ],
    }).compile();
    service = module.get(SyncService);
  });

  it('moves a node and records one operation after the expected revision is updated', async () => {
    await expect(service.applyOperation('c', 'owner', operation, 3)).resolves.toMatchObject({
      success: true, version: 4,
    });
    expect(query.set).toHaveBeenCalledWith(expect.objectContaining({
      version: 4, nodes: [{ id: 'node1', x: 4, y: 8 }],
    }));
    expect(query.where).toHaveBeenCalledWith('id = :id AND version = :expected', { id: 'c', expected: 3 });
    expect(redis.zadd).toHaveBeenCalledWith('canvas:ops:c', 4, expect.any(String));
  });

  it('rejects a stale client before writing', async () => {
    await expect(service.applyOperation('c', 'owner', operation, 1)).resolves.toMatchObject({
      success: false, version: 3,
    });
    expect(query.execute).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('does not log or announce an operation when the database revision races', async () => {
    query.execute.mockResolvedValue({ affected: 0 });
    await expect(service.applyOperation('c', 'owner', operation, 3)).resolves.toMatchObject({ success: false });
    expect(redis.zadd).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('returns missing operations for a reconnecting client', async () => {
    redis.zrangebyscore.mockResolvedValue([JSON.stringify({ operation, version: 3 })]);
    await expect(service.syncClient('c', 2)).resolves.toEqual({
      currentVersion: 3, needsFullState: false, operations: [operation],
    });
    expect(redis.zrangebyscore).toHaveBeenCalledWith('canvas:ops:c', '(2', '+inf');
  });

  it('returns a full snapshot to a fresh client and skips log reads for a current client', async () => {
    await expect(service.syncClient('c', 0)).resolves.toMatchObject({
      needsFullState: true, state: { name: 'Work', version: 3 },
    });
    redis.zrangebyscore.mockClear();
    await expect(service.syncClient('c', 3)).resolves.toEqual({
      currentVersion: 3, needsFullState: false, operations: [],
    });
    expect(redis.zrangebyscore).not.toHaveBeenCalled();
  });
});
