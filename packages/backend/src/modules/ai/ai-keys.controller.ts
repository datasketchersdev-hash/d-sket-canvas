import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
  Logger,
  ParseEnumPipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserAiKeyService } from './services/user-ai-key.service';
import { UpsertAiKeyDto, AiKeyResponseDto } from './dto/user-ai-key.dto';
import { AiProvider } from '../../entities/user-ai-key.entity';

/**
 * #718: ParseEnumPipe requires a numeric or string enum object.
 * Since AiProvider is a string union type, map it to an object for runtime validation.
 */
const AiProviderEnum = { anthropic: 'anthropic', openai: 'openai', gemini: 'gemini' } as const;

/**
 * AI Keys Controller — BYOK (Bring Your Own Key)
 *
 * Endpoints for managing user-owned AI API keys.
 * BYOK users are exempt from the monthly AI usage cap (50 req/month).
 *
 * Base path: /api/v1/ai/keys
 */
@ApiTags('AI Keys (BYOK)')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('ai/keys')
export class AiKeysController {
  private readonly logger = new Logger(AiKeysController.name);

  constructor(private readonly userAiKeyService: UserAiKeyService) {}

  /**
   * POST /api/v1/ai/keys
   * Register or update an API key for a provider.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'AI API 키 등록/갱신 (BYOK)',
    description:
      '사용자의 AI API 키를 등록하거나 갱신합니다. 등록 시 해당 프로바이더의 월 사용량 캡(50회)이 면제됩니다. ' +
      '키는 AES-256-GCM으로 암호화하여 저장됩니다.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: '키 등록/갱신 성공', type: AiKeyResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: '유효성 오류 (키 길이 미달 등)' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: '인증 필요' })
  async upsertKey(
    @CurrentUser('id') userId: string,
    @Body() dto: UpsertAiKeyDto,
  ): Promise<AiKeyResponseDto> {
    this.logger.log(`BYOK upsert: userId=${userId} provider=${dto.provider}`);
    return this.userAiKeyService.upsertKey(userId, dto.provider, dto.apiKey);
  }

  /**
   * GET /api/v1/ai/keys
   * List all registered API keys for the current user (masked).
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'AI API 키 목록 조회',
    description:
      '현재 사용자가 등록한 AI API 키 목록을 반환합니다. 키 값은 앞 8자리만 표시되고 나머지는 마스킹됩니다.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: '키 목록 반환',
    type: [AiKeyResponseDto],
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: '인증 필요' })
  async getKeys(@CurrentUser('id') userId: string): Promise<AiKeyResponseDto[]> {
    return this.userAiKeyService.getKeys(userId);
  }

  /**
   * DELETE /api/v1/ai/keys/:provider
   * Delete a specific provider's API key.
   */
  @Delete(':provider')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'AI API 키 삭제',
    description:
      '특정 프로바이더의 API 키를 삭제합니다. 삭제 후 해당 프로바이더 BYOK 면제가 해제됩니다.',
  })
  @ApiParam({
    name: 'provider',
    enum: ['anthropic', 'openai', 'gemini'],
    description: '삭제할 프로바이더',
  })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: '삭제 성공' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: '키를 찾을 수 없음' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: '인증 필요' })
  async deleteKey(
    @CurrentUser('id') userId: string,
    @Param(
      'provider',
      new ParseEnumPipe(AiProviderEnum, {
        exceptionFactory: () =>
          new BadRequestException(
            `provider must be one of: ${Object.values(AiProviderEnum).join(', ')}`,
          ),
      }),
    )
    provider: AiProvider,
  ): Promise<void> {
    this.logger.log(`BYOK delete: userId=${userId} provider=${provider}`);
    return this.userAiKeyService.deleteKey(userId, provider);
  }
}
