import { DataSource, DataSourceOptions } from 'typeorm';
import { config } from 'dotenv';
import { migrations } from '../../migrations';
import { getTypeOrmPoolConfigFromSource } from './database-pool.config';

// Load environment variables
config();

const typeOrmPoolConfig = getTypeOrmPoolConfigFromSource(
  (key: string) => process.env[key],
  process.env.NODE_ENV || 'development',
) as {
  extra?: Record<string, unknown>;
  maxQueryExecutionTime?: number;
};

const dataSourcePoolConfig = {
  extra: typeOrmPoolConfig.extra,
  maxQueryExecutionTime: typeOrmPoolConfig.maxQueryExecutionTime,
};

const sharedDataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  // #762: rejectUnauthorized: true enforces valid TLS cert in production.
  // Set DATABASE_SSL_REJECT_UNAUTHORIZED=false only for self-signed certs in dev/staging.
  ssl:
    process.env.DATABASE_SSL === 'true'
      ? {
          rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false',
        }
      : false,
  entities: [__dirname + '/../../entities/**/*.entity{.ts,.js}'],
  migrations,
  synchronize: false,
  logging: process.env.DATABASE_LOGGING === 'true',
  migrationsRun: false,
  migrationsTransactionMode: 'each',
  ...dataSourcePoolConfig,
};

export const dataSourceOptions: DataSourceOptions =
  process.env.DATABASE_URL && process.env.DATABASE_URL.length > 0
    ? {
        ...sharedDataSourceOptions,
        url: process.env.DATABASE_URL,
      }
    : {
        ...sharedDataSourceOptions,
        host: process.env.DATABASE_HOST || 'localhost',
        port: parseInt(process.env.DATABASE_PORT || '5432', 10),
        username: process.env.DATABASE_USER || 'postgres',
        password: process.env.DATABASE_PASSWORD || '',
        database: process.env.DATABASE_NAME || 'dsket_canvas',
      };

const dataSource = new DataSource(dataSourceOptions);

export default dataSource;
