import { Test, TestingModule } from '@nestjs/testing';
import { SessionService } from '../session.service';
import { RedisConfigService } from '../../common/config/redis.config';

/**
 * SessionService unit tests — covers the real SessionService class
 * with mocked Redis operations.
 */
describe('SessionService (real)', () => {
  let service: SessionService;

  const mockPipeline = {
    hset: jest.fn().mockReturnThis(),
    hdel: jest.fn().mockReturnThis(),
    sadd: jest.fn().mockReturnThis(),
    srem: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    del: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };

  const mockRedis = {
    pipeline: jest.fn(() => mockPipeline),
    hset: jest.fn().mockResolvedValue(1),
    hdel: jest.fn().mockResolvedValue(1),
    hgetall: jest.fn().mockResolvedValue({}),
    hexists: jest.fn().mockResolvedValue(0),
    hlen: jest.fn().mockResolvedValue(0),
    getdel: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    smembers: jest.fn().mockResolvedValue([]),
    expire: jest.fn().mockResolvedValue(1),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionService,
        { provide: RedisConfigService, useValue: { getClient: () => mockRedis } },
      ],
    }).compile();
    service = module.get<SessionService>(SessionService);
  });

  describe('addUserToCanvas', () => {
    it('uses one participant field for two tabs and indexes each socket for disconnect', async () => {
      await service.addUserToCanvas('c1', 'u1', 'tab-one', 'Alice', null);
      await service.addUserToCanvas('c1', 'u1', 'tab-two', 'Alice', null);
      for (const socketId of ['tab-one', 'tab-two']) {
        expect(mockPipeline.hset).toHaveBeenCalledWith(
          'canvas:sessions:c1', 'user:u1', expect.stringContaining(JSON.stringify(socketId)),
        );
        expect(mockPipeline.set).toHaveBeenCalledWith(
          'socket:session:' + socketId, JSON.stringify({ canvasId: 'c1', userId: 'u1' }), 'EX', expect.any(Number),
        );
      }
    });

    it('should store session data via pipeline', async () => {
      await service.addUserToCanvas('c1', 'u1', 's1', 'Alice', 'https://avatar.png');

      expect(mockRedis.pipeline).toHaveBeenCalled();
      expect(mockPipeline.hset).toHaveBeenCalled();
      expect(mockPipeline.sadd).toHaveBeenCalled();
      expect(mockPipeline.set).toHaveBeenCalled();
      expect(mockPipeline.exec).toHaveBeenCalled();
    });
  });

  describe('removeUserFromCanvas', () => {
    it('should remove session via pipeline', async () => {
      await service.removeUserFromCanvas('c1', 'u1');

      expect(mockPipeline.hdel).toHaveBeenCalled();
      expect(mockPipeline.srem).toHaveBeenCalled();
      expect(mockPipeline.exec).toHaveBeenCalled();
    });
  });

  describe('removeUserBySocketId', () => {
    it('should resolve session from socket mapping and remove', async () => {
      mockRedis.getdel.mockResolvedValue(JSON.stringify({ canvasId: 'c1', userId: 'u1' }));

      await service.removeUserBySocketId('s1');

      expect(mockRedis.getdel).toHaveBeenCalledWith(expect.stringContaining('s1'));
    });

    it('should no-op when socket mapping not found', async () => {
      mockRedis.getdel.mockResolvedValue(null);

      await service.removeUserBySocketId('unknown');
      expect(mockRedis.pipeline).not.toHaveBeenCalled();
    });
  });

  describe('getCanvasParticipants', () => {
    it('should return empty array when no sessions exist', async () => {
      mockRedis.hgetall.mockResolvedValue({});
      const result = await service.getCanvasParticipants('c1');
      expect(result).toEqual([]);
    });

    it('joins cursor and selection data to the correct participant', async () => {
      const user = (id: string) => JSON.stringify({ userId: id, socketId: 's-' + id, userName: id, joinedAt: 1 });
      mockRedis.hgetall
        .mockResolvedValueOnce({ 'user:a': user('a'), 'user:b': user('b') })
        .mockResolvedValueOnce({ b: JSON.stringify({ x: -4, y: 8 }) })
        .mockResolvedValueOnce({ a: JSON.stringify({ nodes: ['n1'], edges: [] }) });
      const users = await service.getCanvasParticipants('c1');
      expect(users).toEqual([
        expect.objectContaining({ userId: 'a', cursor: undefined, selection: { nodes: ['n1'], edges: [] } }),
        expect.objectContaining({ userId: 'b', cursor: { x: -4, y: 8 }, selection: undefined }),
      ]);
    });

    it('should call hgetall for sessions, cursors, and selections', async () => {
      mockRedis.hgetall.mockResolvedValue({});
      await service.getCanvasParticipants('c1');
      // Called 3 times: sessions, cursors, selections
      expect(mockRedis.hgetall).toHaveBeenCalledTimes(3);
    });
  });

  describe('getUserCanvases', () => {
    it('should return set members', async () => {
      mockRedis.smembers.mockResolvedValue(['c1', 'c2']);
      const result = await service.getUserCanvases('u1');
      expect(result).toEqual(['c1', 'c2']);
    });
  });

  describe('isUserInCanvas', () => {
    it('should return true when user exists', async () => {
      mockRedis.hexists.mockResolvedValue(1);
      expect(await service.isUserInCanvas('c1', 'u1')).toBe(true);
    });

    it('should return false when user absent', async () => {
      mockRedis.hexists.mockResolvedValue(0);
      expect(await service.isUserInCanvas('c1', 'u2')).toBe(false);
    });
  });

  describe('getCanvasUserCount', () => {
    it('should return hlen result', async () => {
      mockRedis.hlen.mockResolvedValue(3);
      expect(await service.getCanvasUserCount('c1')).toBe(3);
    });
  });

  describe('updateCursor', () => {
    it('should hset cursor data and set expire', async () => {
      await service.updateCursor('c1', 'u1', { x: 50, y: 100 });
      expect(mockRedis.hset).toHaveBeenCalledWith(
        expect.stringContaining('cursor:'),
        'u1',
        expect.stringContaining('"x":50'),
      );
      expect(mockRedis.expire).toHaveBeenCalled();
    });
  });

  describe('cleanupCanvas', () => {
    it('should delete all keys for a canvas', async () => {
      mockRedis.hgetall.mockResolvedValue({
        u1: JSON.stringify({
          userId: 'u1',
          socketId: 's1',
          userName: 'A',
          userAvatar: null,
          joinedAt: Date.now(),
        }),
      });

      await service.cleanupCanvas('c1');

      expect(mockRedis.pipeline).toHaveBeenCalled();
      expect(mockPipeline.del).toHaveBeenCalled();
      expect(mockPipeline.exec).toHaveBeenCalled();
    });
  });
});
