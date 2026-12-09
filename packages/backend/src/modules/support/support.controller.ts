import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { SupportService, SupportConfig } from './support.service';

/**
 * SupportController
 *
 * Exposes Tawk.to widget configuration for the frontend.
 * This endpoint is public (no authentication required) because it is loaded
 * before the user logs in to initialize the live chat widget.
 */
@ApiTags('Support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Get('config')
  @Public()
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @ApiOperation({
    summary: 'Tawk.to 위젯 설정 조회',
    description:
      'Frontend에서 Tawk.to 라이브채팅 위젯을 초기화할 때 필요한 propertyId와 widgetId를 반환합니다. ' +
      '두 값 모두 설정된 경우 enabled: true. 인증 불필요.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tawk.to 위젯 설정',
    schema: {
      type: 'object',
      properties: {
        propertyId: { type: 'string', example: '5f1234abc567890def123456' },
        widgetId: { type: 'string', example: '1ab2c3d4e' },
        enabled: { type: 'boolean', example: true },
      },
    },
  })
  getConfig(): SupportConfig {
    return this.supportService.getConfig();
  }
}
