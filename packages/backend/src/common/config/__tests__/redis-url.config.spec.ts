import appConfiguration from '../configuration';
import { cacheConfig } from '../cache.config';

describe('Redis URL configuration', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    delete process.env.REDIS_URL;
    delete process.env.REDIS_HOST;
    delete process.env.REDIS_PORT;
    delete process.env.REDIS_PASSWORD;
    delete process.env.REDIS_DB;
    delete process.env.REDIS_CACHE_HOST;
    delete process.env.REDIS_CACHE_PORT;
    delete process.env.REDIS_CACHE_PASSWORD;
    delete process.env.REDIS_CACHE_DB;
    process.env.NODE_ENV = 'development';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('parses REDIS_URL for runtime Redis configuration', () => {
    process.env.REDIS_URL = 'redis://:runtime-secret@redis.example.com:6380/4';

    const config = appConfiguration();

    expect(config.redis).toEqual(
      expect.objectContaining({
        host: 'redis.example.com',
        port: 6380,
        password: 'runtime-secret',
        db: 4,
      }),
    );
  });

  it('keeps split REDIS_* variables overriding REDIS_URL for runtime Redis configuration', () => {
    process.env.REDIS_URL = 'redis://:url-secret@redis.example.com:6380/4';
    process.env.REDIS_HOST = 'split-redis.example.com';
    process.env.REDIS_PORT = '6390';
    process.env.REDIS_PASSWORD = 'split-secret';
    process.env.REDIS_DB = '5';

    const config = appConfiguration();

    expect(config.redis).toEqual(
      expect.objectContaining({
        host: 'split-redis.example.com',
        port: 6390,
        password: 'split-secret',
        db: 5,
      }),
    );
  });

  it('parses REDIS_URL for cache Redis defaults', () => {
    process.env.REDIS_URL = 'redis://:cache-secret@redis.example.com:6380/4';

    const config = cacheConfig();

    expect(config).toEqual(
      expect.objectContaining({
        host: 'redis.example.com',
        port: 6380,
        password: 'cache-secret',
        db: 4,
      }),
    );
  });
});
