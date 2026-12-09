import { Test, TestingModule } from '@nestjs/testing';
import { UserController } from '../user.controller';
import { UserService } from '../user.service';
import { User } from '../../../entities/user.entity';

describe('UserController', () => {
  let controller: UserController;
  const mockUserService = {
    updateProfile: jest.fn(),
    getSettings: jest.fn(),
    updateSettings: jest.fn(),
  };

  const mockUser = { id: 'user-1' } as User;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: mockUserService }],
    }).compile();
    controller = module.get<UserController>(UserController);
  });

  it('PATCH /users/me should delegate to updateProfile', async () => {
    mockUserService.updateProfile.mockResolvedValue({ id: 'user-1', name: 'New' });

    await controller.updateProfile(mockUser, { name: 'New' });

    expect(mockUserService.updateProfile).toHaveBeenCalledWith('user-1', { name: 'New' });
  });

  it('GET /users/me/settings should delegate to getSettings', async () => {
    const settings = {
      theme: 'dark',
      language: 'en',
      notifications: { email: true, push: true },
      aiPromptStrategy: 'raw' as const,
    };
    mockUserService.getSettings.mockResolvedValue(settings);

    const result = await controller.getSettings(mockUser);

    expect(mockUserService.getSettings).toHaveBeenCalledWith('user-1');
    expect(result).toEqual(settings);
  });

  it('PATCH /users/me/settings should delegate to updateSettings', async () => {
    mockUserService.updateSettings.mockResolvedValue({ theme: 'dark' });

    await controller.updateSettings(mockUser, { theme: 'dark' });

    expect(mockUserService.updateSettings).toHaveBeenCalledWith('user-1', { theme: 'dark' });
  });
});
