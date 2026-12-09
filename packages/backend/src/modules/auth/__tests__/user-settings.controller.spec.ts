import { Repository } from 'typeorm';
import { User, SpeechLanguage } from '../../../entities/user.entity';
import { UpdateUserSettingsSchema } from '../dto/update-user-settings.dto';
import { UserSettingsController } from '../user-settings.controller';

describe('UserSettingsController', () => {
  let controller: UserSettingsController;
  let userRepository: jest.Mocked<Repository<User>>;

  const baseUser = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    avatar: null,
    preferences: {},
    speechLanguage: SpeechLanguage.KO,
  } as User;

  beforeEach(() => {
    userRepository = {
      update: jest.fn(),
    } as any;

    controller = new UserSettingsController(userRepository);
  });

  describe('UpdateUserSettingsDto validation', () => {
    it('accepts settings page fields', async () => {
      const result = UpdateUserSettingsSchema.safeParse({
        theme: 'dark',
        language: 'en',
        notifications: { email: false, push: true },
        aiPromptStrategy: 'raw',
      });

      expect(result.success).toBe(true);
      if (result.success) expect(result.data.notifications).toEqual({ email: false, push: true });
    });

    it('rejects invalid enum and nested notification values', async () => {
      const result = UpdateUserSettingsSchema.safeParse({
        theme: 'blue',
        notifications: { email: 'yes' },
        aiPromptStrategy: 'verbose',
      });

      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.map(issue => issue.path[0])).toEqual(
        expect.arrayContaining(['theme', 'notifications', 'aiPromptStrategy']),
      );
    });
  });

  describe('settings round-trip', () => {
    it.each([['en-US,en;q=0.9', 'en'], ['ko-KR', 'ko'], ['ja-JP', 'ja'], ['fr-FR', 'en']])(
      'uses browser %s only when no language was selected',
      (header, language) => expect(controller.getSettings({ ...baseUser, preferences: {} }, header).language).toBe(language),
    );
    it.each(['ko', 'en', 'ja'])('preserves stored %s even when browser language differs', language => {
      expect(controller.getSettings({ ...baseUser, preferences: { language } } as User, 'en-US').language).toBe(language);
      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it('returns stored preferences merged with defaults', () => {
      const result = controller.getSettings({
        ...baseUser,
        preferences: {
          theme: 'dark',
          notifications: { email: false },
          aiPromptStrategy: 'raw',
        },
      });

      expect(result).toEqual({
        theme: 'dark',
        language: 'en',
        notifications: { email: false, push: true },
        aiPromptStrategy: 'raw',
        speechLanguage: SpeechLanguage.KO,
      });
    });

    it('persists partial updates into preferences and returns merged settings', async () => {
      userRepository.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      const user = {
        ...baseUser,
        preferences: {
          theme: 'light',
          language: 'ko',
          notifications: { email: true, push: true },
          aiPromptStrategy: 'summarize',
        },
      } as User;

      const result = await controller.updateSettings(user, {
        theme: 'system',
        language: 'en',
        notifications: { push: false },
        aiPromptStrategy: 'raw',
      });

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        preferences: {
          theme: 'system',
          language: 'en',
          notifications: { email: true, push: false },
          aiPromptStrategy: 'raw',
        },
      });
      expect(result).toEqual({
        theme: 'system',
        language: 'en',
        notifications: { email: true, push: false },
        aiPromptStrategy: 'raw',
        speechLanguage: SpeechLanguage.KO,
      });
    });

    it('updates speech language together with JSONB-backed settings', async () => {
      userRepository.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      const user = { ...baseUser, preferences: { theme: 'light' } } as User;

      await controller.updateSettings(user, {
        theme: 'dark',
        speechLanguage: SpeechLanguage.EN,
      });

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        preferences: { theme: 'dark' },
        speechLanguage: SpeechLanguage.EN,
      });
    });
  });
});
