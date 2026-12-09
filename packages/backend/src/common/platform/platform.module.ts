import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { DataLoaderService, ResponseTransformInterceptor } from '../response';
import { SmartETagInterceptor } from '../etag';
import { CompressionMiddleware } from '../compression';
import { LanguageMiddleware } from '../i18n/language.middleware';
import { CustomThrottlerGuard } from '../throttler/throttler.guard';
import { JwtAuthGuard } from '../../modules/auth';

/**
 * Platform module
 *
 * Aggregates cross-cutting runtime concerns that apply across all feature modules:
 * - Global request middleware
 * - Global auth/throughput guard chain
 * - Global interceptors
 * - Shared request data loader helper
 */
@Module({
  providers: [
    DataLoaderService,
    {
      provide: APP_GUARD,
      useClass: CustomThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useFactory: (): SmartETagInterceptor =>
        new SmartETagInterceptor({ enabled: true, weak: true, algorithm: 'md5' }),
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
  ],
})
export class PlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CompressionMiddleware).forRoutes('*');
    consumer.apply(LanguageMiddleware).forRoutes('*');
  }
}
