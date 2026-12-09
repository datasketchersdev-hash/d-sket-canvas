import { join } from 'path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WinstonModule } from 'nest-winston';

import configuration from '../config/configuration';
import { TypeOrmConfigService } from '../config/typeorm.config';
import { createWinstonConfig } from '../logger/winston.config';
import { cacheConfig, cacheTtlConfig } from '../config/cache.config';
import { CacheModule } from '../cache';
import { RateLimitModule } from '../rate-limit';
import { ThrottlerCoreModule } from '../throttler/throttler.module';
import { ScheduleModule } from '@nestjs/schedule';
import { RedisModule } from '../config/redis.module';
import { EventsModule } from '../events';
import { DatabaseModule } from '../database';
import { DatabasePoolConfig } from '../config/database-pool.config';

/**
 * Infrastructure modules shared across feature areas.
 *
 * Centralizes cross-cutting concerns (config, logging, persistence, cache, rate limit)
 * and keeps `AppModule` focused on feature module composition.
 */
@Module({
  imports: [
    ServeStaticModule.forRoot({
      // This module is nested under dist/common/infrastructure in the runtime image.
      rootPath: join(__dirname, '..', '..', '..', 'public'),
      // Exclude API, health, and socket routes from static file serving
      // Use regex patterns for serve-static@4.x compatibility
      exclude: ['/api/(.*)', '/health(.*)', '/socket.io/(.*)'],
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration, cacheConfig, cacheTtlConfig],
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test', '.env.local', '.env'] : ['.env.local', '.env'],
    }),
    WinstonModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get<string>('nodeEnv', 'development');
        const logLevel = configService.get<string>('logging.level', 'debug');
        return createWinstonConfig(nodeEnv, logLevel);
      },
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const databasePoolConfig = new DatabasePoolConfig(configService);
        return new TypeOrmConfigService(configService, databasePoolConfig).createTypeOrmOptions();
      },
    }),
    ScheduleModule.forRoot(),
    RedisModule,
    DatabaseModule,
    EventsModule,
    CacheModule,
    RateLimitModule,
    ThrottlerCoreModule,
  ],
  providers: [DatabasePoolConfig],
})
export class InfrastructureModule {}
