import { ConfigService } from '@nestjs/config';
import { migrations } from '../../../migrations';
import { TypeOrmConfigService } from '../typeorm.config';

describe('TypeOrmConfigService', () => {
  function createConfigService(values: Record<string, unknown>): ConfigService {
    return {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
  }

  it('uses DATABASE_URL-style database config when present for runtime connections', () => {
    const configService = createConfigService({
      nodeEnv: 'production',
      database: {
        url: 'postgresql://runtime_user:runtime_pw@db.example.com:5432/runtime_db',
        host: 'localhost',
        port: 5432,
        user: 'ignored_user',
        password: 'ignored_password',
        name: 'ignored_db',
        ssl: true,
        synchronize: false,
        logging: false,
      },
    });

    const options = new TypeOrmConfigService(configService).createTypeOrmOptions();

    expect(options).toEqual(
      expect.objectContaining({
        type: 'postgres',
        url: 'postgresql://runtime_user:runtime_pw@db.example.com:5432/runtime_db',
        ssl: { rejectUnauthorized: false },
        synchronize: false,
        migrationsRun: false,
      }),
    );
    expect(options).not.toHaveProperty('host');
    expect(options).not.toHaveProperty('database');
    expect(options).not.toHaveProperty('username');
    expect(options).not.toHaveProperty('password');
  });

  it('keeps schema synchronization disabled outside development even when requested', () => {
    const configService = createConfigService({
      nodeEnv: 'production',
      database: {
        host: 'db.example.com',
        port: 5432,
        user: 'app_user',
        password: 'app_password',
        name: 'app_db',
        ssl: true,
        synchronize: true,
        logging: false,
      },
    });

    const options = new TypeOrmConfigService(configService).createTypeOrmOptions();

    expect(options).toEqual(
      expect.objectContaining({
        type: 'postgres',
        host: 'db.example.com',
        port: 5432,
        username: 'app_user',
        password: 'app_password',
        database: 'app_db',
        synchronize: false,
        migrationsRun: false,
      }),
    );
  });

  it('uses the same explicit migration registry as the guarded CLI', () => {
    const configService = createConfigService({
      nodeEnv: 'development',
      database: {
        host: 'localhost',
        port: 5432,
        user: 'canvas',
        password: 'canvas_dev_password',
        name: 'canvas_dev',
        ssl: false,
        synchronize: false,
        logging: false,
      },
    });

    const options = new TypeOrmConfigService(configService).createTypeOrmOptions();

    expect(options.migrations).toBe(migrations);
  });

  it('applies shared pool, timeout, and retry options to TypeORM runtime config', () => {
    const configService = createConfigService({
      nodeEnv: 'production',
      database: {
        url: 'postgresql://runtime_user:runtime_pw@db.example.com:5432/runtime_db',
        host: 'ignored_host',
        port: 5432,
        user: 'ignored_user',
        password: 'ignored_password',
        name: 'ignored_db',
        ssl: true,
        synchronize: false,
        logging: true,
      },
      DATABASE_POOL_MAX: 12,
      DATABASE_POOL_MIN: 3,
      DATABASE_IDLE_TIMEOUT: 15000,
      DATABASE_CONNECTION_TIMEOUT: 12000,
      DATABASE_QUERY_TIMEOUT: 45000,
      DATABASE_STATEMENT_TIMEOUT: 60000,
      DATABASE_RETRY_ATTEMPTS: 9,
      DATABASE_RETRY_DELAY: 2500,
    });

    const options = new TypeOrmConfigService(configService).createTypeOrmOptions();

    expect(options).toEqual(
      expect.objectContaining({
        retryAttempts: 9,
        retryDelay: 2500,
        maxQueryExecutionTime: 60000,
        extra: expect.objectContaining({
          max: 12,
          min: 3,
          idleTimeoutMillis: 15000,
          connectionTimeoutMillis: 12000,
          query_timeout: 45000,
          statement_timeout: 60000,
          application_name: 'dsket-canvas-production',
        }),
      }),
    );
  });

  it('uses env override default retry policy when retry env values are not set', () => {
    const configService = createConfigService({
      nodeEnv: 'development',
      database: {
        host: 'db.example.com',
        port: 5432,
        user: 'app_user',
        password: 'app_password',
        name: 'app_db',
        ssl: false,
        synchronize: false,
        logging: false,
      },
    });

    const options = new TypeOrmConfigService(configService).createTypeOrmOptions();

    expect(options).toEqual(
      expect.objectContaining({
        retryAttempts: 3,
        retryDelay: 3000,
      }),
    );
  });
});
