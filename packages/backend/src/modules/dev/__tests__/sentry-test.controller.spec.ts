import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';

import { AdminGuard } from '../../../common/guards/admin.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { IS_PUBLIC_KEY } from '../../auth/decorators/public.decorator';
import { SentryTestController } from '../sentry-test.controller';

describe('SentryTestController', () => {
  it('keeps the backend 5xx probe admin-only and non-public', () => {
    const handler = SentryTestController.prototype.triggerBackend5xx;

    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([JwtAuthGuard, AdminGuard]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, SentryTestController)).toBeUndefined();
  });

  it('stays disabled unless SENTRY_TEST_PROBE_ENABLED is true', () => {
    const configService = { get: jest.fn().mockReturnValue('false') } as unknown as ConfigService;
    const controller = new SentryTestController(configService);

    expect(() => controller.triggerBackend5xx()).toThrow(NotFoundException);
    expect(configService.get).toHaveBeenCalledWith('SENTRY_TEST_PROBE_ENABLED', 'false');
  });

  it('throws a controlled backend 5xx probe error when explicitly enabled', () => {
    const configService = { get: jest.fn().mockReturnValue('true') } as unknown as ConfigService;
    const controller = new SentryTestController(configService);

    expect(() => controller.triggerBackend5xx()).toThrow('SENTRY_BACKEND_TEST_5XX');
  });
});
