/**
 * EmbeddingMetricsService Unit Tests (#1116)
 */

import { Test, TestingModule } from '@nestjs/testing';
import { EmbeddingMetricsService } from '../embedding-metrics.service';
import { RedisConfigService } from '../../../../../common/config/redis.config';

const mockPipeline = {
  hincrby: jest.fn().mockReturnThis(),
  expire: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue([]),
};

const mockRedis = {
  pipeline: jest.fn().mockReturnValue(mockPipeline),
  hgetall: jest.fn().mockResolvedValue(null),
};

const mockRedisConfig = {
  getClient: jest.fn().mockReturnValue(mockRedis),
};

describe('EmbeddingMetricsService (#1116)', () => {
  let service: EmbeddingMetricsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingMetricsService,
        { provide: RedisConfigService, useValue: mockRedisConfig },
      ],
    }).compile();
    service = module.get<EmbeddingMetricsService>(EmbeddingMetricsService);
  });

  describe('recordApiCall', () => {
    it('should HINCRBY api_calls, api_texts, total_tokens and set EXPIRE', async () => {
      await service.recordApiCall(50, 1234);

      expect(mockPipeline.hincrby).toHaveBeenCalledWith(
        expect.stringContaining('meeting:embedding:metrics:daily:'),
        'api_calls',
        1,
      );
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'api_texts', 50);
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'total_tokens', 1234);
      expect(mockPipeline.expire).toHaveBeenCalledWith(expect.any(String), 30 * 24 * 3600);
      expect(mockPipeline.exec).toHaveBeenCalled();
    });

    it('should record 0 tokens when API response has no usage field', async () => {
      await service.recordApiCall(10, 0);
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'total_tokens', 0);
    });
  });

  describe('recordCacheResult', () => {
    it('should HINCRBY cache_hits and cache_misses', async () => {
      await service.recordCacheResult(8, 2);
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'cache_hits', 8);
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'cache_misses', 2);
    });

    it('should skip pipeline when both are 0', async () => {
      await service.recordCacheResult(0, 0);
      expect(mockPipeline.hincrby).not.toHaveBeenCalled();
    });

    it('should only record hits when misses=0', async () => {
      await service.recordCacheResult(5, 0);
      expect(mockPipeline.hincrby).toHaveBeenCalledWith(expect.any(String), 'cache_hits', 5);
      expect(mockPipeline.hincrby).not.toHaveBeenCalledWith(
        expect.any(String),
        'cache_misses',
        expect.any(Number),
      );
    });
  });

  describe('getTodayMetrics', () => {
    it('should return empty object when no metrics exist', async () => {
      mockRedis.hgetall.mockResolvedValue(null);
      const result = await service.getTodayMetrics();
      expect(result).toEqual({});
    });

    it('should parse Redis hash fields as numbers', async () => {
      mockRedis.hgetall.mockResolvedValue({
        api_calls: '3',
        api_texts: '150',
        total_tokens: '4500',
        cache_hits: '120',
        cache_misses: '30',
      });
      const result = await service.getTodayMetrics();
      expect(result).toEqual({
        api_calls: 3,
        api_texts: 150,
        total_tokens: 4500,
        cache_hits: 120,
        cache_misses: 30,
      });
    });
  });
});
