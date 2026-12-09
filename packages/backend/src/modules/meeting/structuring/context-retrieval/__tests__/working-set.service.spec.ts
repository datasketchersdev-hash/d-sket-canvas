/**
 * MeetingContextWorkingSetService Unit Tests (#1104)
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { MeetingContextWorkingSetService } from '../working-set.service';
import { RedisConfigService } from '../../../../../common/config/redis.config';

const mockRedis = {
  zadd: jest.fn().mockResolvedValue(1),
  zremrangebyrank: jest.fn().mockResolvedValue(0),
  expire: jest.fn().mockResolvedValue(1),
  zrevrangebyscore: jest.fn().mockResolvedValue([]),
  del: jest.fn().mockResolvedValue(1),
};

const mockRedisConfigService = {
  getClient: jest.fn().mockReturnValue(mockRedis),
};

// Default: 90-minute TTL (#1129) → keyTtl = max(7200, 90*60*2) = 10800s
const mockConfigService = {
  get: jest.fn((key: string, defaultVal): unknown =>
    key === 'MEETING_CONTEXT_WORKING_SET_TTL_MINUTES' ? (defaultVal ?? 90) : defaultVal,
  ),
};

describe('MeetingContextWorkingSetService', () => {
  let service: MeetingContextWorkingSetService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingContextWorkingSetService,
        { provide: RedisConfigService, useValue: mockRedisConfigService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<MeetingContextWorkingSetService>(MeetingContextWorkingSetService);
  });

  describe('addActivity', () => {
    it('should ZADD all nodeIds with the current timestamp', async () => {
      await service.addActivity('session-1', ['node-a', 'node-b']);

      expect(mockRedis.zadd).toHaveBeenCalledWith(
        'meeting:working-set:session-1',
        expect.any(Number),
        'node-a',
        expect.any(Number),
        'node-b',
      );
    });

    it('should trim the set to MAX_WORKING_SET_SIZE', async () => {
      await service.addActivity('session-1', ['node-a']);
      expect(mockRedis.zremrangebyrank).toHaveBeenCalledWith(
        'meeting:working-set:session-1',
        0,
        -51,
      );
    });

    it('should refresh the key TTL (≥ 2× ttlMinutes window)', async () => {
      await service.addActivity('session-1', ['node-a']);
      // default ttlMinutes=90 (#1129) → keyTtl = max(7200, 90*60*2) = 10800
      expect(mockRedis.expire).toHaveBeenCalledWith('meeting:working-set:session-1', 10800);
    });

    it('should no-op when nodeIds is empty', async () => {
      await service.addActivity('session-1', []);
      expect(mockRedis.zadd).not.toHaveBeenCalled();
    });
  });

  describe('getRecent', () => {
    it('should call ZREVRANGEBYSCORE with time window and limit', async () => {
      mockRedis.zrevrangebyscore.mockResolvedValue(['node-b', 'node-a']);
      const result = await service.getRecent('session-1', 5, 10);

      expect(mockRedis.zrevrangebyscore).toHaveBeenCalledWith(
        'meeting:working-set:session-1',
        '+inf',
        expect.any(Number),
        'LIMIT',
        0,
        10,
      );
      expect(result).toEqual(['node-b', 'node-a']);
    });

    it('should use configured ttlMinutes (90 min default) and limit=10 when not specified', async () => {
      mockRedis.zrevrangebyscore.mockResolvedValue([]);
      await service.getRecent('session-2');

      // call args: (key, '+inf', since, 'LIMIT', offset, count)
      const call = mockRedis.zrevrangebyscore.mock.calls[0];
      const since = call[2] as number;
      // since should be ~90 minutes ago
      const expectedSince = Date.now() - 90 * 60 * 1000;
      expect(since).toBeGreaterThan(expectedSince - 1000); // within 1s
      expect(call[3]).toBe('LIMIT');
      expect(call[4]).toBe(0);
      expect(call[5]).toBe(10);
    });

    it('should expose ttlMinutes property (default 90)', () => {
      expect(service.ttlMinutes).toBe(90);
    });
  });

  describe('clear', () => {
    it('should DEL the working set key', async () => {
      await service.clear('session-1');
      expect(mockRedis.del).toHaveBeenCalledWith('meeting:working-set:session-1');
    });
  });
});
