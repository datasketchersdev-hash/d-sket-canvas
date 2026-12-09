/**
 * TypeORM configuration for NestJS module.
 *
 * Migration system (#336):
 *   - Migration files live in: src/migrations/
 *   - DataSource for CLI:      src/common/config/data-source.ts
 *   - Audit first:             pnpm migration:audit
 *   - Run migrations:          MIGRATION_RUN_APPROVED_PENDING=<names> pnpm migration:run
 *   - Generate migration:      pnpm migration:generate -- src/migrations/<Name>
 *   - Revert last migration:   pnpm migration:revert
 *
 * migrationsRun is intentionally set to false — migrations must be applied
 * explicitly via the guarded CLI after the audit baseline is clean.
 * In development, DATABASE_SYNCHRONIZE=true can be used instead.
 */
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions, TypeOrmOptionsFactory } from '@nestjs/typeorm';
import { DatabaseConfiguration } from './configuration';
import { DatabasePoolConfig } from './database-pool.config';
import { migrations } from '../../migrations';

@Injectable()
export class TypeOrmConfigService implements TypeOrmOptionsFactory {
  constructor(
    private readonly configService: ConfigService,
    private readonly databasePoolConfig: DatabasePoolConfig,
  ) {}

  createTypeOrmOptions(): TypeOrmModuleOptions {
    const dbConfig = this.configService.get<DatabaseConfiguration>('database');
    const nodeEnv = this.configService.get<string>('nodeEnv');

    if (!dbConfig) {
      throw new InternalServerErrorException('Database configuration is not defined');
    }

    const sharedOptions = {
      type: 'postgres' as const,
      ssl: dbConfig.ssl ? { rejectUnauthorized: false } : false,
      entities: [__dirname + '/../../entities/**/*.entity{.ts,.js}'],
      migrations,
      synchronize: nodeEnv === 'development' && dbConfig.synchronize,
      logging: dbConfig.logging,
      autoLoadEntities: true,
      // The guarded CLI requires migration:audit plus MIGRATION_RUN_APPROVED_PENDING.
      migrationsRun: false,
      ...this.databasePoolConfig.getTypeOrmPoolConfig(),
    };

    if (dbConfig.url) {
      return {
        ...sharedOptions,
        url: dbConfig.url,
      } as TypeOrmModuleOptions;
    }

    return {
      ...sharedOptions,
      host: dbConfig.host,
      port: dbConfig.port,
      username: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.name,
    } as TypeOrmModuleOptions;
  }
}
