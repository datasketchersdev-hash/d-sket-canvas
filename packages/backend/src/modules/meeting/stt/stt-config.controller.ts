import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { SttConfigService } from './stt-config.service';
import { SttConfigResponseDto } from './dto/stt-config.dto';

@ApiTags('STT')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('stt')
export class SttConfigController {
  constructor(private readonly sttConfigService: SttConfigService) {}

  @Get('config')
  @ApiOperation({ summary: 'Get STT client configuration (WS URL, provider, fallbacks)' })
  @ApiResponse({ status: 200, type: SttConfigResponseDto })
  getConfig(): SttConfigResponseDto {
    return this.sttConfigService.getConfig() as SttConfigResponseDto;
  }
}
