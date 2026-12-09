import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { CacheService, CacheKeys } from './cache.service';

describe('CacheService', () => {
  let service: CacheService;
  let cacheManager: any;

  const mockCacheManager = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    stores: [],
  };

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: any) => {
      const config: Record<string, any> = {
        'cache.keyPrefix': 'dsket:cache:',
        'cacheTtl.userProfile': 900,
        'cacheTtl.canvasList': 300,
        'cacheTtl.canvasDetail': 300,
        'cacheTtl.templateList': 3600,
        'cacheTtl.folderTree': 300,
        'cacheTtl.permissions': 600,
      };
      return config[key] ?? defaultValue;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheService,
        {
          provide: CACHE_MANAGER,
          useValue: mockCacheManager,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<CacheService>(CacheService);
    cacheManager = module.get(CACHE_MANAGER);

    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('get', () => {
    it('should retrieve value from cache', async () => {
      const key = 'test:key';
      const value = { data: 'test' };
      mockCacheManager.get.mockResolvedValue(value);

      const result = await service.get(key);

      expect(result).toEqual(value);
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
    });

    it('should return undefined on cache miss', async () => {
      const key = 'test:key';
      mockCacheManager.get.mockResolvedValue(undefined);

      const result = await service.get(key);

      expect(result).toBeUndefined();
    });

    it('should handle errors gracefully', async () => {
      const key = 'test:key';
      mockCacheManager.get.mockRejectedValue(new Error('Cache error'));

      const result = await service.get(key);

      expect(result).toBeUndefined();
    });
  });

  describe('set', () => {
    it('should set value in cache with TTL', async () => {
      const key = 'test:key';
      const value = { data: 'test' };
      const ttl = 300;

      await service.set(key, value, ttl);

      expect(mockCacheManager.set).toHaveBeenCalledWith(key, value, ttl * 1000);
    });

    it('should set value without TTL', async () => {
      const key = 'test:key';
      const value = { data: 'test' };

      await service.set(key, value);

      expect(mockCacheManager.set).toHaveBeenCalledWith(key, value, undefined);
    });

    it('should handle errors gracefully', async () => {
      const key = 'test:key';
      const value = { data: 'test' };
      mockCacheManager.set.mockRejectedValue(new Error('Cache error'));

      await expect(service.set(key, value)).resolves.not.toThrow();
    });
  });

  describe('del', () => {
    it('should delete value from cache', async () => {
      const key = 'test:key';

      await service.del(key);

      expect(mockCacheManager.del).toHaveBeenCalledWith(key);
    });

    it('should handle errors gracefully', async () => {
      const key = 'test:key';
      mockCacheManager.del.mockRejectedValue(new Error('Cache error'));

      await expect(service.del(key)).resolves.not.toThrow();
    });
  });

  describe('getOrSet', () => {
    it('should return cached value if exists', async () => {
      const key = 'test:key';
      const cachedValue = { data: 'cached' };
      mockCacheManager.get.mockResolvedValue(cachedValue);

      const factory = jest.fn();
      const result = await service.getOrSet(key, factory, 300);

      expect(result).toEqual(cachedValue);
      expect(factory).not.toHaveBeenCalled();
    });

    it('should call factory and cache result on miss', async () => {
      const key = 'test:key';
      const factoryValue = { data: 'fresh' };
      mockCacheManager.get.mockResolvedValue(undefined);

      const factory = jest.fn().mockResolvedValue(factoryValue);
      const result = await service.getOrSet(key, factory, 300);

      expect(result).toEqual(factoryValue);
      expect(factory).toHaveBeenCalled();
      expect(mockCacheManager.set).toHaveBeenCalledWith(key, factoryValue, 300 * 1000);
    });
  });

  describe('getTtl', () => {
    it('should return TTL for user profile', () => {
      const ttl = service.getTtl('userProfile');
      expect(ttl).toBe(900);
    });

    it('should return TTL for canvas list', () => {
      const ttl = service.getTtl('canvasList');
      expect(ttl).toBe(300);
    });

    it('should return default TTL for unknown type', () => {
      const ttl = service.getTtl('unknown' as any);
      expect(ttl).toBe(300);
    });
  });

  describe('CacheKeys', () => {
    it('should generate correct canvas list key', () => {
      const key = CacheKeys.canvasList('user-123');
      expect(key).toBe('canvas:list:user-123');
    });

    it('should generate correct canvas detail key', () => {
      const key = CacheKeys.canvasDetail('canvas-456');
      expect(key).toBe('canvas:detail:canvas-456');
    });

    it('should generate correct user profile key', () => {
      const key = CacheKeys.userProfile('user-789');
      expect(key).toBe('user:profile:user-789');
    });

    it('should generate correct folder tree key', () => {
      const key = CacheKeys.folderTree('workspace-123');
      expect(key).toBe('folder:tree:workspace-123');
    });

    it('should generate correct template list key', () => {
      const key = CacheKeys.templateList('productivity');
      expect(key).toBe('template:list:productivity');
    });

    it('should generate correct template list key without category', () => {
      const key = CacheKeys.templateList();
      expect(key).toBe('template:list:all');
    });

    it('should generate correct user permissions key', () => {
      const key = CacheKeys.userPermissions('user-123', 'canvas', 'canvas-456');
      expect(key).toBe('user:permissions:user-123:canvas:canvas-456');
    });
  });

  describe('invalidateCanvas', () => {
    it('should invalidate canvas cache for user', async () => {
      const canvasId = 'canvas-123';
      const userId = 'user-456';

      await service.invalidateCanvas(canvasId, userId);

      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.canvasDetail(canvasId));
      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.canvasList(userId));
      expect(mockCacheManager.del).toHaveBeenCalledWith(
        CacheKeys.canvasDetailUser(canvasId, userId),
      );
    });

    it('should invalidate canvas cache without user', async () => {
      const canvasId = 'canvas-123';

      await service.invalidateCanvas(canvasId);

      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.canvasDetail(canvasId));
    });
  });

  describe('invalidateFolder', () => {
    it('should invalidate folder cache', async () => {
      const workspaceId = 'workspace-123';
      const folderId = 'folder-456';

      await service.invalidateFolder(workspaceId, folderId);

      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.folderTree(workspaceId));
      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.folderDetail(folderId));
    });

    it('should invalidate folder cache without folder ID', async () => {
      const workspaceId = 'workspace-123';

      await service.invalidateFolder(workspaceId);

      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.folderTree(workspaceId));
    });
  });

  describe('invalidateTemplate', () => {
    it('should invalidate template cache', async () => {
      const templateId = 'template-123';
      const category = 'productivity';

      await service.invalidateTemplate(templateId, category);

      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.templateDetail(templateId));
      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.templateList(category));
      expect(mockCacheManager.del).toHaveBeenCalledWith(CacheKeys.templateList());
    });
  });
});
