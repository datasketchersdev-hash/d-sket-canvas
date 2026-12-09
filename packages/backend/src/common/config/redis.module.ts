import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RedisConfigService } from './redis.config';

/**
 * RedisModule (#558)
 *
 * @Global() — RedisConfigService is registered once here and available
 * everywhere without re-declaring it in individual module providers.
 *
 * Usage: import RedisModule in AppModule only.
 * All other modules can inject RedisConfigService directly.
 */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [RedisConfigService],
  exports: [RedisConfigService],
})
export class RedisModule {}
