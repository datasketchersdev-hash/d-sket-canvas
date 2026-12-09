describe('dataSourceOptions', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    delete process.env.DATABASE_URL;
    delete process.env.DATABASE_HOST;
    delete process.env.DATABASE_PORT;
    delete process.env.DATABASE_USER;
    delete process.env.DATABASE_PASSWORD;
    delete process.env.DATABASE_NAME;
    delete process.env.DATABASE_POOL_MAX;
    delete process.env.DATABASE_POOL_MIN;
    delete process.env.DATABASE_IDLE_TIMEOUT;
    delete process.env.DATABASE_QUERY_TIMEOUT;
    delete process.env.DATABASE_STATEMENT_TIMEOUT;
    delete process.env.DATABASE_CONNECTION_TIMEOUT;
    delete process.env.DATABASE_RETRY_ATTEMPTS;
    delete process.env.DATABASE_RETRY_DELAY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('uses DATABASE_URL when a target audit or migration URL is provided', async () => {
    process.env.DATABASE_URL = 'postgresql://audit_user:audit_pw@db.example.com:6543/audit_db';

    const { dataSourceOptions } = await import('../data-source');

    expect(dataSourceOptions).toEqual(
      expect.objectContaining({
        type: 'postgres',
        url: 'postgresql://audit_user:audit_pw@db.example.com:6543/audit_db',
      }),
    );
    expect(dataSourceOptions).not.toHaveProperty('host');
    expect(dataSourceOptions).not.toHaveProperty('database');
  });

  it('falls back to split database environment variables for local development', async () => {
    process.env.DATABASE_HOST = 'localhost';
    process.env.DATABASE_PORT = '5544';
    process.env.DATABASE_USER = 'local_user';
    process.env.DATABASE_PASSWORD = 'local_pw';
    process.env.DATABASE_NAME = 'local_db';

    const { dataSourceOptions } = await import('../data-source');

    expect(dataSourceOptions).toEqual(
      expect.objectContaining({
        type: 'postgres',
        host: 'localhost',
        port: 5544,
        username: 'local_user',
        password: 'local_pw',
        database: 'local_db',
      }),
    );
    expect(dataSourceOptions).not.toHaveProperty('url');
  });

  it('applies shared pool, timeout, and retry settings from environment variables', async () => {
    process.env.DATABASE_URL = 'postgresql://audit_user:audit_pw@db.example.com:6543/audit_db';
    process.env.DATABASE_POOL_MAX = '15';
    process.env.DATABASE_POOL_MIN = '4';
    process.env.DATABASE_IDLE_TIMEOUT = '12000';
    process.env.DATABASE_CONNECTION_TIMEOUT = '8000';
    process.env.DATABASE_QUERY_TIMEOUT = '30000';
    process.env.DATABASE_STATEMENT_TIMEOUT = '90000';
    process.env.DATABASE_RETRY_ATTEMPTS = '11';
    process.env.DATABASE_RETRY_DELAY = '2000';

    const { dataSourceOptions } = await import('../data-source');

    expect(dataSourceOptions).toEqual(
      expect.objectContaining({
        url: 'postgresql://audit_user:audit_pw@db.example.com:6543/audit_db',
        retryAttempts: 11,
        retryDelay: 2000,
        maxQueryExecutionTime: 90000,
        extra: expect.objectContaining({
          max: 15,
          min: 4,
          idleTimeoutMillis: 12000,
          connectionTimeoutMillis: 8000,
          query_timeout: 30000,
          statement_timeout: 90000,
        }),
      }),
    );
  });
});
