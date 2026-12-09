/**
 * EmbeddingCacheService Unit Tests (#1105)
 */

import { Test, TestingModule } from '@nestjs/testing';
import { EmbeddingCacheService } from '../embedding-cache.service';
import { EmbeddingMetricsService } from '../embedding-metrics.service';
import { RedisConfigService } from '../../../../../common/config/redis.config';
import { MockEmbeddingProvider } from '../mock-embedding.provider';

const mockPipeline = {
  set: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue([]),
};

const mockRedis = {
  mget: jest.fn(),
  pipeline: jest.fn().mockReturnValue(mockPipeline),
  del: jest.fn().mockResolvedValue(1),
};

const mockRedisConfig = {
  getClient: jest.fn().mockReturnValue(mockRedis),
};

const mockEmbeddingMetrics = {
  recordCacheResult: jest.fn().mockResolvedValue(undefined),
  recordApiCall: jest.fn().mockResolvedValue(undefined),
};

describe('EmbeddingCacheService', () => {
  let service: EmbeddingCacheService;
  let provider: MockEmbeddingProvider;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmbeddingCacheService,
        { provide: RedisConfigService, useValue: mockRedisConfig },
        { provide: EmbeddingMetricsService, useValue: mockEmbeddingMetrics },
      ],
    }).compile();

    service = module.get<EmbeddingCacheService>(EmbeddingCacheService);
    provider = new MockEmbeddingProvider();
  });

  describe('getOrComputeBatch — all cache hits', () => {
    it('should return cached vectors without calling the provider', async () => {
      const vec = JSON.stringify([0.1, 0.2, 0.3]);
      mockRedis.mget.mockResolvedValue([vec, vec]);
      const embedSpy = jest.spyOn(provider, 'embedBatch');

      const result = await service.getOrComputeBatch(['hello', 'world'], provider);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual([0.1, 0.2, 0.3]);
      expect(embedSpy).not.toHaveBeenCalled();
    });
  });

  describe('getOrComputeBatch — all cache misses', () => {
    it('should embed missing texts and cache results', async () => {
      mockRedis.mget.mockResolvedValue([null, null]);
      const embedSpy = jest.spyOn(provider, 'embedBatch');

      const result = await service.getOrComputeBatch(['hello', 'world'], provider);

      expect(embedSpy).toHaveBeenCalledWith(['hello', 'world']);
      expect(result).toHaveLength(2);
      // Results should be non-empty vectors from mock provider
      expect(result[0].length).toBeGreaterThan(0);
      // Should cache the results
      expect(mockPipeline.set).toHaveBeenCalledTimes(2);
      expect(mockPipeline.exec).toHaveBeenCalled();
    });
  });

  describe('getOrComputeBatch — partial cache hits', () => {
    it('should only embed uncached texts', async () => {
      const cachedVec = JSON.stringify([0.5, 0.5]);
      mockRedis.mget.mockResolvedValue([cachedVec, null]);
      const embedSpy = jest.spyOn(provider, 'embedBatch');

      const result = await service.getOrComputeBatch(['cached', 'uncached'], provider);

      expect(embedSpy).toHaveBeenCalledWith(['uncached']);
      expect(result[0]).toEqual([0.5, 0.5]);
      expect(result[1].length).toBeGreaterThan(0);
    });
  });

  describe('getOrComputeBatch — empty input', () => {
    it('should return empty array for empty input', async () => {
      const result = await service.getOrComputeBatch([], provider);
      expect(result).toEqual([]);
      expect(mockRedis.mget).not.toHaveBeenCalled();
    });
  });

  describe('getOrComputeBatch — provider failure', () => {
    it('should return empty vectors and not throw when provider fails', async () => {
      mockRedis.mget.mockResolvedValue([null]);
      jest.spyOn(provider, 'embedBatch').mockRejectedValue(new Error('API timeout'));

      const result = await service.getOrComputeBatch(['fail'], provider);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual([]);
    });
  });

  describe('getOrCompute', () => {
    it('should delegate to getOrComputeBatch for single text', async () => {
      const vec = JSON.stringify([1, 2, 3]);
      mockRedis.mget.mockResolvedValue([vec]);

      const result = await service.getOrCompute('hello', provider);
      expect(result).toEqual([1, 2, 3]);
    });
  });

  describe('invalidate', () => {
    it('should DEL the cache key for the given text', async () => {
      await service.invalidate('some text');
      expect(mockRedis.del).toHaveBeenCalledWith(
        expect.stringContaining('meeting:embedding:node:'),
      );
    });
  });
});
