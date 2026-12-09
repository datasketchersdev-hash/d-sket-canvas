import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserService } from '../user.service';
import { User } from '../../../entities/user.entity';
import { UpdateUserSettingsDto } from '../dto/user-settings.dto';

/**
 * UserService Unit Tests
 *
 * Tests for user profile and settings management:
 * - Profile updates (name, avatar)
 * - Settings retrieval with default merging
 * - Settings updates with partial merging
 * - TypeORM update() vs save() distinction (CLAUDE.md #1)
 */
describe('UserService', () => {
  let service: UserService;
  let mockUserRepo: jest.Mocked<Repository<User>>;

  const DEFAULT_SETTINGS = {
    theme: 'system' as const,
    language: 'ko',
    notifications: { email: true, push: true },
    aiPromptStrategy: 'summarize' as const,
  };

  const baseUser: Partial<User> = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    avatar: null,
    preferences: {},
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    mockUserRepo = {
      update: jest.fn(),
      findOneOrFail: jest.fn(),
      save: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService, { provide: getRepositoryToken(User), useValue: mockUserRepo }],
    }).compile();
    service = module.get<UserService>(UserService);
  });

  describe('updateProfile', () => {
    it('should update name only', async () => {
      const updatedUser = { ...baseUser, name: 'New Name' };
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue(updatedUser as User);

      const result = await service.updateProfile('user-1', { name: 'New Name' });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', { name: 'New Name' });
      expect(result.name).toBe('New Name');
    });

    it('should update avatar to a URL', async () => {
      const avatar = 'https://cdn.example.com/img.png';
      const updatedUser = { ...baseUser, avatar };
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue(updatedUser as User);

      const result = await service.updateProfile('user-1', { avatar });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', { avatar });
      expect(result.avatar).toBe(avatar);
    });

    it('should set avatar to null (remove)', async () => {
      const updatedUser = { ...baseUser, avatar: null };
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue(updatedUser as User);

      const result = await service.updateProfile('user-1', { avatar: null });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', { avatar: null });
      expect(result.avatar).toBeNull();
    });

    it('should skip update when dto is empty', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser } as User);

      await service.updateProfile('user-1', {});

      expect(mockUserRepo.update).not.toHaveBeenCalled();
      expect(mockUserRepo.findOneOrFail).toHaveBeenCalled();
    });

    it('should update both name and avatar together', async () => {
      const updatedUser = {
        ...baseUser,
        name: 'New Name',
        avatar: 'https://cdn.example.com/img.png',
      };
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue(updatedUser as User);

      const result = await service.updateProfile('user-1', {
        name: 'New Name',
        avatar: 'https://cdn.example.com/img.png',
      });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', {
        name: 'New Name',
        avatar: 'https://cdn.example.com/img.png',
      });
      expect(result.name).toBe('New Name');
      expect(result.avatar).toBe('https://cdn.example.com/img.png');
    });

    it('should use repository.update() not save() per CLAUDE.md #1', async () => {
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, name: 'Updated' } as User);

      await service.updateProfile('user-1', { name: 'Updated' });

      expect(mockUserRepo.update).toHaveBeenCalled();
      expect(mockUserRepo.save).not.toHaveBeenCalled();
    });

    it('should return user without sensitive fields', async () => {
      const fullUser = { ...baseUser, passwordHash: 'hashed', credits: 100 } as any;
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });
      mockUserRepo.findOneOrFail.mockResolvedValue(fullUser);

      const result = await service.updateProfile('user-1', { name: 'New' });

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('email');
      expect(result).toHaveProperty('name');
      expect(result).toHaveProperty('avatar');
      // Verify only those 4 fields are returned
      expect(Object.keys(result).length).toBe(4);
    });

    it('should throw when user not found', async () => {
      mockUserRepo.findOneOrFail.mockRejectedValue(new Error('User not found'));

      await expect(service.updateProfile('user-1', { name: 'New' })).rejects.toThrow(
        'User not found',
      );
    });
  });

  describe('getSettings', () => {
    it('should return defaults when preferences is empty', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, preferences: {} } as User);

      const settings = await service.getSettings('user-1');

      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('should return defaults when preferences is null', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: null as any,
      } as User);

      const settings = await service.getSettings('user-1');

      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('should return stored values merged with defaults', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { theme: 'dark', notifications: { email: false } },
      } as User);

      const settings = await service.getSettings('user-1');

      expect(settings.theme).toBe('dark');
      expect(settings.notifications.email).toBe(false);
      expect(settings.notifications.push).toBe(true); // default
      expect(settings.language).toBe('ko'); // default
      expect(settings.aiPromptStrategy).toBe('summarize'); // default
    });

    it('should merge partial notification preferences with defaults', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { notifications: { email: false } },
      } as User);

      const settings = await service.getSettings('user-1');

      expect(settings.notifications.email).toBe(false);
      expect(settings.notifications.push).toBe(true);
    });

    it('should return all settings even when only some are stored', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { theme: 'light', language: 'en' },
      } as User);

      const settings = await service.getSettings('user-1');

      expect(settings.theme).toBe('light');
      expect(settings.language).toBe('en');
      expect(settings.notifications).toEqual(DEFAULT_SETTINGS.notifications);
      expect(settings.aiPromptStrategy).toBe(DEFAULT_SETTINGS.aiPromptStrategy);
    });

    it('should throw when user not found', async () => {
      mockUserRepo.findOneOrFail.mockRejectedValue(new Error('User not found'));

      await expect(service.getSettings('user-1')).rejects.toThrow('User not found');
    });
  });

  describe('updateSettings', () => {
    it('should partially update settings (theme only)', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, preferences: {} } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', { theme: 'dark' });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', {
        preferences: { theme: 'dark' },
      });
      expect(result.theme).toBe('dark');
    });

    it('should deep-merge notifications (partial update)', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { notifications: { email: true, push: true } },
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', {
        notifications: { push: false },
      });

      const savedPrefs = (mockUserRepo.update.mock.calls[0][1] as any).preferences;
      expect(savedPrefs.notifications).toEqual({ email: true, push: false });
      expect(result.notifications).toEqual({ email: true, push: false });
    });

    it('should update aiPromptStrategy', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, preferences: {} } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', { aiPromptStrategy: 'raw' });

      expect(result.aiPromptStrategy).toBe('raw');
    });

    it('should merge partial updates with existing preferences', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: {
          theme: 'light',
          language: 'en',
          aiPromptStrategy: 'raw',
          notifications: { email: true, push: false },
        },
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', { theme: 'dark' });

      const savedPrefs = (mockUserRepo.update.mock.calls[0][1] as any).preferences;
      // Verify that other fields are preserved
      expect(savedPrefs.theme).toBe('dark');
      expect(savedPrefs.language).toBe('en');
      expect(savedPrefs.aiPromptStrategy).toBe('raw');
      expect(savedPrefs.notifications).toEqual({ email: true, push: false });
    });

    it('should update multiple settings at once', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, preferences: {} } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', {
        theme: 'dark',
        language: 'en',
        aiPromptStrategy: 'raw',
      });

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-1', {
        preferences: {
          theme: 'dark',
          language: 'en',
          aiPromptStrategy: 'raw',
        },
      });
      expect(result.theme).toBe('dark');
      expect(result.language).toBe('en');
      expect(result.aiPromptStrategy).toBe('raw');
    });

    it('should skip undefined fields in dto', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { language: 'en', aiPromptStrategy: 'raw' },
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const dto: UpdateUserSettingsDto = {
        theme: 'dark',
        language: undefined,
        notifications: undefined,
        aiPromptStrategy: undefined,
      };

      const result = await service.updateSettings('user-1', dto);

      const savedPrefs = (mockUserRepo.update.mock.calls[0][1] as any).preferences;
      expect(savedPrefs.theme).toBe('dark');
      expect(savedPrefs.language).toBe('en'); // preserved
      expect(savedPrefs.aiPromptStrategy).toBe('raw'); // preserved
    });

    it('should handle notification merge when starting from empty preferences', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: {},
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', {
        notifications: { email: false },
      });

      const savedPrefs = (mockUserRepo.update.mock.calls[0][1] as any).preferences;
      expect(savedPrefs.notifications.email).toBe(false);
      expect(result.notifications.email).toBe(false);
      expect(result.notifications.push).toBe(true); // default
    });

    it('should use repository.update() not save() per CLAUDE.md #1', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({ ...baseUser, preferences: {} } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      await service.updateSettings('user-1', { theme: 'dark' });

      expect(mockUserRepo.update).toHaveBeenCalled();
      expect(mockUserRepo.save).not.toHaveBeenCalled();
    });

    it('should return result with defaults applied', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: { theme: 'light' },
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', { language: 'ja' });

      expect(result).toEqual({
        theme: 'light',
        language: 'ja',
        notifications: DEFAULT_SETTINGS.notifications,
        aiPromptStrategy: DEFAULT_SETTINGS.aiPromptStrategy,
      });
    });

    it('should handle complex nested updates', async () => {
      mockUserRepo.findOneOrFail.mockResolvedValue({
        ...baseUser,
        preferences: {
          theme: 'system',
          language: 'ko',
          notifications: { email: true, push: false },
          aiPromptStrategy: 'summarize',
        },
      } as User);
      mockUserRepo.update.mockResolvedValue({ affected: 1, raw: '', generatedMaps: [] });

      const result = await service.updateSettings('user-1', {
        theme: 'dark',
        language: 'en',
        notifications: { email: false, push: true },
        aiPromptStrategy: 'raw',
      });

      const savedPrefs = (mockUserRepo.update.mock.calls[0][1] as any).preferences;
      expect(savedPrefs).toEqual({
        theme: 'dark',
        language: 'en',
        notifications: { email: false, push: true },
        aiPromptStrategy: 'raw',
      });
      expect(result).toEqual({
        theme: 'dark',
        language: 'en',
        notifications: { email: false, push: true },
        aiPromptStrategy: 'raw',
      });
    });

    it('should throw when user not found', async () => {
      mockUserRepo.findOneOrFail.mockRejectedValue(new Error('User not found'));

      await expect(service.updateSettings('user-1', { theme: 'dark' })).rejects.toThrow(
        'User not found',
      );
    });
  });
});
