import { Injectable, Inject, Logger } from '@nestjs/common';
import { User } from '../../entities/user.entity';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserSettingsDto, UserSettingsResponseDto } from './dto/user-settings.dto';
import { IUserRepository, USER_REPOSITORY } from './repositories';

const DEFAULT_SETTINGS: UserSettingsResponseDto = {
  theme: 'system',
  language: 'ko',
  notifications: { email: true, push: true },
  aiPromptStrategy: 'summarize',
};

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
  ) {}

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<{
    id: string;
    email: string;
    name: string;
    avatar: string | null;
  }> {
    // TypeORM save() ignores nullable FK nulls — use update() (CLAUDE.md #1)
    const updateData: Record<string, unknown> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.avatar !== undefined) updateData.avatar = dto.avatar;

    if (Object.keys(updateData).length > 0) {
      await this.userRepository.update(userId, updateData);
      this.logger.log(`Profile updated for user ${userId}`);
    }

    const user = await this.userRepository.findOneByOrFail({ id: userId });
    return { id: user.id, email: user.email, name: user.name, avatar: user.avatar };
  }

  async getSettings(userId: string): Promise<UserSettingsResponseDto> {
    const user = await this.userRepository.findOneByOrFail({ id: userId });
    return this.mergeDefaults(user.preferences);
  }

  async updateSettings(
    userId: string,
    dto: UpdateUserSettingsDto,
  ): Promise<UserSettingsResponseDto> {
    const user = await this.userRepository.findOneByOrFail({ id: userId });
    const current = user.preferences || {};

    const merged = {
      ...current,
      ...(dto.theme !== undefined && { theme: dto.theme }),
      ...(dto.language !== undefined && { language: dto.language }),
      ...(dto.aiPromptStrategy !== undefined && { aiPromptStrategy: dto.aiPromptStrategy }),
      ...(dto.notifications !== undefined && {
        notifications: { ...current.notifications, ...dto.notifications },
      }),
    };

    await this.userRepository.update(userId, { preferences: merged });
    this.logger.log(`Settings updated for user ${userId}`);

    return this.mergeDefaults(merged);
  }

  private mergeDefaults(prefs: User['preferences']): UserSettingsResponseDto {
    return {
      theme: prefs?.theme ?? DEFAULT_SETTINGS.theme,
      language: prefs?.language ?? DEFAULT_SETTINGS.language,
      notifications: {
        email: prefs?.notifications?.email ?? DEFAULT_SETTINGS.notifications.email,
        push: prefs?.notifications?.push ?? DEFAULT_SETTINGS.notifications.push,
      },
      aiPromptStrategy: prefs?.aiPromptStrategy ?? DEFAULT_SETTINGS.aiPromptStrategy,
    };
  }
}
