import {
  Controller,
  Post,
  Body,
  Headers,
  RawBodyRequest,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { ChannelTalkService } from './channel-talk.service';
import { ChannelTalkWebhookDto } from './dto/channel-talk-webhook.dto';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';

/**
 * Channel Talk CS Webhook Controller
 *
 * Endpoint: POST /api/v1/cs/webhook
 *
 * Channel Talk calls this endpoint when a user sends a message.
 * The endpoint:
 *   1. Verifies X-CH-Signature header (HMAC-SHA256 of raw body using CHANNEL_TALK_SECRET_KEY)
 *   2. Returns 200 immediately (Channel Talk retries if no 200 within timeout)
 *   3. Processes the message asynchronously (hard-block → escalate, or Claude → reply)
 */
@ApiTags('CS')
@Controller('cs')
export class ChannelTalkController {
  private readonly logger = new Logger(ChannelTalkController.name);
  private readonly secretKey: string;

  private readonly enabled: boolean;

  constructor(
    private readonly channelTalkService: ChannelTalkService,
    private readonly configService: ConfigService,
  ) {
    this.secretKey = this.configService.get<string>('CHANNEL_TALK_SECRET_KEY', '');
    this.enabled = this.configService.get<string>('CHANNEL_TALK_ENABLED', 'false') === 'true';
  }

  @Post('webhook')
  @Public() // External webhook — JWT auth bypassed; HMAC-SHA256 signature verification applied inside handler
  @Throttle({ webhook: { limit: 100, ttl: 60 } }) // 100 req/min — Channel Talk webhook
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Channel Talk webhook receiver',
    description:
      'Receives user messages from Channel Talk, verifies HMAC signature, ' +
      'then routes through Claude AI for auto-reply or escalates to a human agent. ' +
      'Controlled by CHANNEL_TALK_ENABLED env var.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Webhook acknowledged' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid signature' })
  async handleWebhook(
    @Body() payload: ChannelTalkWebhookDto,
    @Headers('x-ch-signature') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<{ ok: boolean }> {
    // 0. Feature flag — disabled 시 즉시 200 반환, 처리 스킵
    if (!this.enabled) {
      this.logger.debug('[ChannelTalk] disabled (CHANNEL_TALK_ENABLED=false) — skipping');
      return { ok: true };
    }

    // 1. Signature 검증 (secret key 설정된 경우에만 강제)
    if (this.secretKey) {
      this.verifySignature(req.rawBody, signature);
    }

    this.logger.debug(`[ChannelTalk] webhook type=${payload.type}`);

    // 2. 즉시 200 반환 후 비동기 처리
    //    (Channel Talk는 응답 지연 시 재시도 → 중복 처리 방지)
    this.channelTalkService.handleWebhook(payload).catch((err: Error) => {
      this.logger.error(`[ChannelTalk] handler error: ${err.message}`);
    });

    return { ok: true };
  }

  /**
   * Channel Talk Webhook Signature 검증.
   * Channel Talk는 HMAC-SHA256(rawBody, CHANNEL_TALK_SECRET_KEY)을 Base64로 인코딩하여
   * X-CH-Signature 헤더로 전송합니다.
   */
  private verifySignature(rawBody: Buffer | undefined, signature: string | undefined): void {
    if (!signature) {
      throw new UnauthorizedException('Missing X-CH-Signature header');
    }

    const body = rawBody ?? Buffer.alloc(0);
    const expected = crypto.createHmac('sha256', this.secretKey).update(body).digest('base64');

    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
      this.logger.warn('[ChannelTalk] Signature mismatch — possible forged request');
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }
}
