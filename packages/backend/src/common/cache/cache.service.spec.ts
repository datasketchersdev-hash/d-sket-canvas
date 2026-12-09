import type { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { CacheKeys, CacheService } from './cache.service';

describe('CacheService canvas invalidation', () => {
  it('invalidates a canvas save by exact key without a Redis keyspace scan', async () => {
    const del = jest.fn().mockResolvedValue(undefined);
    const service = new CacheService({ del } as unknown as Cache, {
      get: jest.fn().mockReturnValue('dsket:cache:'),
    } as unknown as ConfigService);
    const scan = jest.spyOn(service, 'delByPattern');

    await service.invalidateCanvas('canvas-1', 'user-1');

    expect(del.mock.calls).toEqual([
      [CacheKeys.canvasDetail('canvas-1')],
      [CacheKeys.canvasList('user-1')],
    ]);
    expect(scan).not.toHaveBeenCalled();
  });
});
