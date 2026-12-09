import { Controller, Post, Body, HttpCode, HttpStatus, Logger } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { TawkToService } from './tawk-to.service';
import { TawkToWebhookDto } from './dto/tawk-to-webhook.dto';

/**
 * Tawk.to CS Webhook Controller
 *
 * Endpoint: POST /api/v1/tawk-to/webhook
 *
 * Tawk.to calls this endpoint on chat events (chat:start, chat:end, etc.).
 * The endpoint:
 *   1. Returns 200 immediately (Tawk.to retries on timeout)
 *   2. Processes the message asynchronously (hard-block → escalate, or Claude → reply)
 *
 * Authentication: @Public() — webhook comes from Tawk.to servers, not authenticated users.
 * Rate limited to 100 req/min to prevent abuse.
 */
@ApiTags('CS')
@Controller('tawk-to')
export class TawkToController {
  private readonly logger = new Logger(TawkToController.name);
  private readonly enabled: boolean;

  constructor(
    private readonly tawkToService: TawkToService,
    private readonly configService: ConfigService,
  ) {
    this.enabled = this.configService.get<string>('TAWKTO_ENABLED', 'false') === 'true';
  }

  @Post('webhook')
  @Public()
  @Throttle({ webhook: { limit: 100, ttl: 60 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tawk.to webhook receiver',
    description:
      'Receives chat events from Tawk.to, routes visitor messages through Claude AI ' +
      'for auto-reply or sends escalation message. Controlled by TAWKTO_ENABLED env var.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Webhook acknowledged' })
  async handleWebhook(@Body() payload: TawkToWebhookDto): Promise<{ ok: boolean }> {
    if (!this.enabled) {
      this.logger.debug('[Tawk.to] disabled (TAWKTO_ENABLED=false) — skipping');
      return { ok: true };
    }

    this.logger.debug(`[Tawk.to] webhook event=${payload.event}`);

    // Return 200 immediately, process asynchronously
    this.tawkToService.handleWebhook(payload).catch((err: Error) => {
      this.logger.error(`[Tawk.to] handler error: ${err.message}`);
    });

    return { ok: true };
  }
}
