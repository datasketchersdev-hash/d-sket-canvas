import { Controller, Get, Patch, Body, UseGuards, HttpCode, HttpStatus, Inject, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { User, SpeechLanguage } from '../../entities/user.entity';
import { UpdateUserSettingsDto, UserSettingsResponseDto } from './dto';
import { IAuthUserRepository, AUTH_USER_REPOSITORY } from './repositories';

const DEFAULT_SETTINGS: UserSettingsResponseDto = {
  theme: 'system',
  language: 'en',
  notifications: { email: true, push: true },
  aiPromptStrategy: 'summarize',
  speechLanguage: SpeechLanguage.KO,
};

/**
 * User Settings Controller
 *
 * Handles user settings endpoints:
 * - GET  /users/me/settings
 * - PATCH /users/me/settings
 */
@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Controller('users')
export class UserSettingsController {
  constructor(
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepository: IAuthUserRepository,
  ) {}

  @Get('me/settings')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get user settings', description: 'Returns current user settings.' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User settings',
    type: UserSettingsResponseDto,
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  getSettings(
    @CurrentUser() user: User,
    @Headers('accept-language') acceptLanguage?: string,
  ): UserSettingsResponseDto {
    return this.mergeDefaults(user, acceptLanguage);
  }

  @Patch('me/settings')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update user settings',
    description: 'Updates user settings. Supports partial updates.',
  })
  @ApiBody({ type: UpdateUserSettingsDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Settings updated successfully',
    type: UserSettingsResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid input' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  async updateSettings(
    @CurrentUser() user: User,
    @Body() dto: UpdateUserSettingsDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<UserSettingsResponseDto> {
    const current = user.preferences || {};
    const mergedPreferences: User['preferences'] = {
      ...current,
      ...(dto.theme !== undefined && { theme: dto.theme }),
      ...(dto.language !== undefined && { language: dto.language }),
      ...(dto.aiPromptStrategy !== undefined && { aiPromptStrategy: dto.aiPromptStrategy }),
      ...(dto.notifications !== undefined && {
        notifications: { ...current.notifications, ...dto.notifications },
      }),
    };

    const updateData: Partial<User> = {};
    if (
      dto.theme !== undefined ||
      dto.language !== undefined ||
      dto.aiPromptStrategy !== undefined ||
      dto.notifications !== undefined
    ) {
      updateData.preferences = mergedPreferences;
      user.preferences = mergedPreferences;
    }

    if (dto.speechLanguage !== undefined) {
      updateData.speechLanguage = dto.speechLanguage;
      user.speechLanguage = dto.speechLanguage;
    }

    if (Object.keys(updateData).length > 0) {
      await this.userRepository.update(user.id, updateData);
    }

    return this.mergeDefaults(user, acceptLanguage);
  }

  private mergeDefaults(user: User, acceptLanguage?: string): UserSettingsResponseDto {
    const preferences = user.preferences || {};
    const primaryLanguage = acceptLanguage?.split(',')[0]?.split(';')[0]?.trim().toLowerCase().split('-')[0];
    const browserLanguage = primaryLanguage && ['ko', 'en', 'ja'].includes(primaryLanguage)
      ? primaryLanguage as UserSettingsResponseDto['language']
      : DEFAULT_SETTINGS.language;

    return {
      theme: preferences.theme ?? DEFAULT_SETTINGS.theme,
      language: preferences.language ?? browserLanguage,
      notifications: {
        email: preferences.notifications?.email ?? DEFAULT_SETTINGS.notifications.email,
        push: preferences.notifications?.push ?? DEFAULT_SETTINGS.notifications.push,
      },
      aiPromptStrategy: preferences.aiPromptStrategy ?? DEFAULT_SETTINGS.aiPromptStrategy,
      speechLanguage: user.speechLanguage ?? DEFAULT_SETTINGS.speechLanguage,
    };
  }
}
