import { ForbiddenException } from '@nestjs/common';
import { CacheKeys, type CacheService } from '../../../common/cache';
import type { ITransactionManager } from '../../../common/database';
import { CanvasStatus } from '../../../entities/canvas.entity';
import type { PermissionService } from '../../permission/permission.service';
import type { PlanLimitService } from '../../subscription/plan-limit.service';
import { CanvasService } from '../canvas.service';
import type { ICanvasRepository } from '../repositories';

const canvas = {
  id: 'canvas-1', ownerId: 'owner', status: CanvasStatus.ACTIVE,
  version: 4, updatedAt: new Date('2026-01-01T00:00:00Z'), thumbnailUrl: null,
};
const key = CacheKeys.canvasDetail(canvas.id);

function createService() {
  const repository = {
    findOne: jest.fn().mockResolvedValue(canvas),
    findDetailById: jest.fn().mockResolvedValue(canvas),
  };
  const cache = { get: jest.fn(), set: jest.fn() };
  const permissions = { checkCanvasPermission: jest.fn().mockResolvedValue(true) };
  const service = new CanvasService(
    repository as unknown as ICanvasRepository,
    cache as unknown as CacheService,
    {} as PlanLimitService,
    {} as ITransactionManager,
    permissions as unknown as PermissionService,
  );
  return { service, repository, cache, permissions };
}

describe('Canvas detail cache', () => {
  it('serves a fresh owner cache hit with one metadata read', async () => {
    const { service, repository, cache, permissions } = createService();
    const stored = { ...canvas, updatedAt: canvas.updatedAt.toISOString() };
    cache.get.mockResolvedValue(stored);
    permissions.checkCanvasPermission.mockResolvedValue(true);

    await expect(service.findOne(canvas.id, canvas.ownerId)).resolves.toBe(stored);
    expect(repository.findOne).toHaveBeenCalledTimes(1);
    expect(repository.findDetailById).not.toHaveBeenCalled();
    expect(permissions.checkCanvasPermission).not.toHaveBeenCalled();
    expect(cache.get).toHaveBeenCalledWith(key);
  });

  it('only shares cached content with callers whose grant is still valid', async () => {
    const { service, cache, permissions } = createService();
    cache.get.mockResolvedValue(canvas);
    permissions.checkCanvasPermission.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(service.findOne(canvas.id, 'viewer')).resolves.toBe(canvas);
    await expect(service.findOne(canvas.id, 'viewer')).rejects.toThrow(ForbiddenException);
    expect(permissions.checkCanvasPermission).toHaveBeenCalledTimes(2);
    expect(cache.get).toHaveBeenCalledTimes(1);
    expect(cache.get).toHaveBeenCalledWith(key);
  });

  it('refreshes a cached detail when metadata changes without a version bump', async () => {
    const { service, repository, cache } = createService();
    const updated = {
      ...canvas, updatedAt: new Date('2026-01-02T00:00:00Z'), thumbnailUrl: 'canvas-thumbnails/test.webp',
    };
    repository.findOne.mockResolvedValue(updated);
    repository.findDetailById.mockResolvedValue(updated);
    cache.get.mockResolvedValue(canvas);

    await expect(service.findOne(canvas.id, canvas.ownerId)).resolves.toMatchObject({ thumbnailUrl: updated.thumbnailUrl });
    expect(repository.findDetailById).toHaveBeenCalledWith(canvas.id);
    expect(cache.set).toHaveBeenCalledWith(key,
      expect.objectContaining({ thumbnailUrl: updated.thumbnailUrl }), expect.any(Number));
  });

  it('preserves owner, folder and graph fields for a cold shared-viewer read', async () => {
    const { service, repository, permissions } = createService();
    const full = {
      ...canvas, name: 'Shared board', nodes: [{ id: 'n1' }], edges: [], settings: {},
      owner: { id: 'owner', name: 'Owner', avatar: null },
      folder: { id: 'folder', name: 'Folder' },
    };
    repository.findDetailById.mockResolvedValue(full);
    await expect(service.findOne(canvas.id, 'viewer')).resolves.toMatchObject({
      name: full.name, nodes: full.nodes, edges: [], settings: { showMinimap: false },
      owner: full.owner, folder: full.folder,
    });
    expect(permissions.checkCanvasPermission).toHaveBeenCalledWith('viewer', canvas.id, 'viewer');
    expect(repository.findDetailById).toHaveBeenCalledTimes(1);
  });

  it('checks the current grant if ownership changes before loading uncached content', async () => {
    const { service, repository, cache, permissions } = createService();
    repository.findDetailById.mockResolvedValue({ ...canvas, ownerId: 'new-owner' });
    permissions.checkCanvasPermission.mockImplementation(async () => repository.findOne.mock.calls.length === 0);

    await expect(service.findOne(canvas.id, canvas.ownerId)).rejects.toThrow(ForbiddenException);
    expect(cache.set).not.toHaveBeenCalled();
  });
});
