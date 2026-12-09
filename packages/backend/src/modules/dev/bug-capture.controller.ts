/**
 * BugCaptureController (#1278)
 *
 * POST /internal/bug-capture — DevDrawer "어색해" 버튼 수신.
 * NODE_ENV !== 'production' 게이트 (production에서는 404).
 */

import {
  Controller,
  Post,
  Body,
  Logger,
  ForbiddenException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { SkipThrottle } from '@nestjs/throttler';
import { BugCaptureService } from './bug-capture.service';
import { BugCaptureDto } from './bug-capture.dto';

@ApiTags('Dev - Internal')
@Controller('internal')
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
export class BugCaptureController {
  private readonly logger = new Logger(BugCaptureController.name);
  private readonly isProduction: boolean;

  constructor(private readonly bugCaptureService: BugCaptureService) {
    this.isProduction = process.env.NODE_ENV === 'production';
  }

  @Post('bug-capture')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'LLM regression 보고 (dev only)' })
  @ApiResponse({ status: 201, description: 'regression corpus 적재 완료' })
  @ApiResponse({ status: 403, description: 'production 환경에서 접근 불가' })
  async capture(@Body() dto: BugCaptureDto): Promise<{
    success: boolean;
    corpusId: string;
    gitlabIssueUrl: string | null;
    telegramSent: boolean;
  }> {
    if (this.isProduction) {
      throw new ForbiddenException('Bug capture is not available in production');
    }

    this.logger.log(
      `[bug-capture] Received: label=${dto.label} fixture=${dto.fixtureId ?? 'none'} mode=${dto.mode ?? 'none'}`,
    );

    const result = await this.bugCaptureService.capture(dto);

    return {
      success: true,
      corpusId: result.id,
      gitlabIssueUrl: result.gitlabIssueUrl,
      telegramSent: result.telegramSent,
    };
  }
}
