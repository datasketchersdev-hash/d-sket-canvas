import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { AdminGuard } from '../../common/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('Dev - Internal')
@Controller('internal/sentry-test')
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
export class SentryTestController {
  constructor(private readonly configService: ConfigService) {}

  @Post('backend-5xx')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @HttpCode(HttpStatus.INTERNAL_SERVER_ERROR)
  @ApiOperation({ summary: 'Trigger a controlled backend 5xx for Sentry rollout verification' })
  @ApiResponse({ status: 500, description: 'Controlled Sentry test exception thrown' })
  @ApiResponse({ status: 404, description: 'Probe disabled unless SENTRY_TEST_PROBE_ENABLED=true' })
  triggerBackend5xx(): never {
    if (this.configService.get<string>('SENTRY_TEST_PROBE_ENABLED', 'false') !== 'true') {
      throw new NotFoundException('Sentry test probe is disabled');
    }

    throw new Error('SENTRY_BACKEND_TEST_5XX');
  }
}
