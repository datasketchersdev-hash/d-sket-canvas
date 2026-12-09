import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { CompressionMiddleware } from '../compression';
import { DataLoaderService, ResponseTransformInterceptor } from '../response';
import { LanguageMiddleware } from '../i18n/language.middleware';
import { SmartETagInterceptor } from '../etag';
import { CustomThrottlerGuard } from '../throttler/throttler.guard';
import { JwtAuthGuard } from '../../modules/auth';
import { PlatformModule } from './platform.module';

type ProviderMetadata = {
  provide?: unknown;
  useClass?: unknown;
  useFactory?: unknown;
};

const normalizeProvider = (provider: unknown): { provide: unknown; useClass?: unknown; useFactory?: unknown } => {
  if (typeof provider === 'function' || typeof provider === 'object') {
    if (provider === null || provider === undefined) {
      return { provide: provider };
    }
    if (typeof provider === 'function') {
      return { provide: provider };
    }
    return provider as ProviderMetadata;
  }
  return { provide: provider };
};

describe('PlatformModule', () => {
  it('registers expected providers and global composition', () => {
    const rawProviders = (Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PlatformModule) ??
      []) as unknown[];
    const providers = rawProviders.map(normalizeProvider);

    expect(providers).toHaveLength(5);

    const guardProviders = providers.filter(provider => provider?.provide === APP_GUARD);
    expect(guardProviders).toHaveLength(2);
    const guardClasses = guardProviders
      .map(p => p.useClass)
      .filter(x => Boolean(x))
      .map(x => x as Function);
    expect(guardClasses).toEqual(expect.arrayContaining([CustomThrottlerGuard, JwtAuthGuard]));

    const interceptorProviders = providers.filter(provider => provider?.provide === APP_INTERCEPTOR);
    expect(interceptorProviders).toHaveLength(2);
    const interceptorClasses = interceptorProviders
      .map(p => p.useClass)
      .filter(x => Boolean(x))
      .map(x => x as Function);
    expect(interceptorClasses).toEqual(expect.arrayContaining([ResponseTransformInterceptor]));

    const dataLoaderProvider = providers.find(provider => provider?.provide === DataLoaderService);
    expect(dataLoaderProvider).toBeDefined();
  });

  it('configures global middleware pipeline', () => {
    const forRoutes = jest.fn().mockReturnThis();
    const apply = jest.fn().mockReturnValue({ forRoutes });
    const consumer = { apply, forRoutes };

    const module = new PlatformModule();
    module.configure(consumer as any);

    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply).toHaveBeenNthCalledWith(1, CompressionMiddleware);
    expect(apply).toHaveBeenNthCalledWith(2, LanguageMiddleware);
    expect(forRoutes).toHaveBeenCalledTimes(2);
    expect(forRoutes).toHaveBeenCalledWith('*');
  });

  it('does not alias interceptor factory/class with middleware classes', () => {
    const rawProviders = (Reflect.getMetadata(MODULE_METADATA.PROVIDERS, PlatformModule) ??
      []) as unknown[];
    const providers = rawProviders.map(normalizeProvider);

    const etagProvider = providers.find(
      provider => provider?.provide === APP_INTERCEPTOR && typeof provider.useFactory === 'function',
    );
    expect(etagProvider?.useFactory).toBeDefined();
    expect(etagProvider?.useClass).toBeUndefined();

    const transformedProvider = providers.find(
      provider =>
        provider?.provide === APP_INTERCEPTOR &&
        provider.useClass === ResponseTransformInterceptor,
    );
    expect(transformedProvider).toBeDefined();
    expect(etagProvider?.useFactory).toBeDefined();
    expect(SmartETagInterceptor).toBeDefined();
  });
});
