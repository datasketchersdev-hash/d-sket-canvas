import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Request, Response } from 'express';

import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { GoogleOAuthStateService } from '../google-oauth-state.service';
import { User, AuthProvider } from '../../../entities/user.entity';
import { RegisterDto } from '../dto/register.dto';
import { RefreshTokenDto } from '../dto/tokens.dto';

/**
 * AuthController Unit Tests
 *
 * These tests cover all authentication HTTP endpoints with mocked services.
 */
describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthService;
  let configService: ConfigService;

  // Mock user data
  const mockUser: Partial<User> = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
    avatar: null,
    provider: AuthProvider.LOCAL,
    emailVerified: false,
    credits: 100,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockTokens = {
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
  };

  const mockAuthResponse = {
    ...mockTokens,
    user: {
      id: mockUser.id,
      email: mockUser.email,
      name: mockUser.name,
      avatar: mockUser.avatar,
    },
  };

  // Mock AuthService
  const mockAuthService = {
    validateUser: jest.fn(),
    generateTokens: jest.fn(),
    register: jest.fn(),
    login: jest.fn(),
    refreshTokens: jest.fn(),
    logout: jest.fn(),
    getUserById: jest.fn(),
    validateOAuthUser: jest.fn(),
  };

  // Mock ConfigService
  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?): string => {
      const config: Record<string, string> = {
        'cors.origins[0]': 'http://localhost:3001',
      };
      return config[key] || defaultValue;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        { provide: GoogleOAuthStateService, useValue: {} },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService);
    configService = module.get<ConfigService>(ConfigService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(controller).toBeDefined();
    });
  });

  describe('POST /auth/register', () => {
    const request = { headers: { 'accept-language': 'ko' } } as Request;
    const registerDto: RegisterDto = {
      email: 'new@example.com',
      password: 'Password123!',
      name: 'New User',
    };

    it('blocks only new email signup when explicitly disabled', async () => {
      mockConfigService.get.mockReturnValueOnce('false');
      await expect(controller.register(registerDto, request)).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockAuthService.register).not.toHaveBeenCalled();
    });

    describe('successful registration', () => {
      it('should return auth response with tokens and user', async () => {
        mockAuthService.register.mockResolvedValue(mockAuthResponse);

        const result = await controller.register(registerDto, request);

        expect(result).toHaveProperty('accessToken');
        expect(result).toHaveProperty('refreshToken');
        expect(result).toHaveProperty('user');
        expect(mockAuthService.register).toHaveBeenCalledWith(registerDto, 'ko');
      });
    });

    describe('registration failures', () => {
      it('should throw ConflictException for duplicate email', async () => {
        mockAuthService.register.mockRejectedValue(
          new ConflictException('User with this email already exists'),
        );

        await expect(controller.register(registerDto, request)).rejects.toThrow(ConflictException);
      });
    });
  });

  describe('POST /auth/login', () => {
    describe('successful login', () => {
      it('should return auth response with tokens and user', async () => {
        mockAuthService.login.mockResolvedValue(mockAuthResponse);

        const mockRequest = {
          user: mockUser,
        } as unknown as Request;

        const result = await controller.login(mockRequest);

        expect(result).toHaveProperty('accessToken');
        expect(result).toHaveProperty('refreshToken');
        expect(result).toHaveProperty('user');
        expect(mockAuthService.login).toHaveBeenCalledWith(mockUser);
      });
    });
  });

  describe('POST /auth/refresh', () => {
    describe('successful token refresh', () => {
      it('should return new tokens', async () => {
        const userWithToken = { ...mockUser, refreshToken: 'old-refresh-token' };
        mockAuthService.refreshTokens.mockResolvedValue(mockTokens);

        const mockRequest = {
          user: userWithToken,
        } as unknown as Request;

        const result = await controller.refreshTokens(mockRequest);

        expect(result).toHaveProperty('accessToken');
        expect(result).toHaveProperty('refreshToken');
        expect(mockAuthService.refreshTokens).toHaveBeenCalledWith(
          mockUser.id,
          'old-refresh-token',
        );
      });
    });

    describe('refresh failures', () => {
      it('should throw UnauthorizedException for invalid refresh token', async () => {
        mockAuthService.refreshTokens.mockRejectedValue(
          new UnauthorizedException('Invalid refresh token'),
        );

        const mockRequest = {
          user: { ...mockUser, refreshToken: 'invalid-token' },
        } as unknown as Request;

        await expect(controller.refreshTokens(mockRequest)).rejects.toThrow(UnauthorizedException);
      });
    });
  });

  describe('POST /auth/logout', () => {
    describe('successful logout', () => {
      it('should return success message', async () => {
        mockAuthService.logout.mockResolvedValue(undefined);

        const refreshTokenDto: RefreshTokenDto = {
          refreshToken: 'refresh-token-to-invalidate',
        };

        const mockRes = {
          clearCookie: jest.fn(),
        } as unknown as Response;

        const req = { headers: { authorization: 'Bearer current-access-token' } } as Request;
        const result = await controller.logout(mockUser as User, refreshTokenDto, mockRes, req);

        expect(result).toEqual({ message: 'Logout successful' });
        expect(mockAuthService.logout).toHaveBeenCalledWith(
          mockUser.id,
          'current-access-token',
          refreshTokenDto.refreshToken,
        );
      });

      it.each([undefined, 'cookie-refresh-token'])(
        'signs out the bearer token when the request body has no refresh token',
        async cookieToken => {
          const req = {
            headers: { authorization: 'Bearer current-access-token' },
            cookies: { refresh_token: cookieToken },
          } as unknown as Request;
          const res = { clearCookie: jest.fn() } as unknown as Response;
          await controller.logout(mockUser as User, {}, res, req);
          expect(mockAuthService.logout).toHaveBeenCalledWith(mockUser.id, 'current-access-token', cookieToken);
          expect(res.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/' });
        },
      );
    });
  });

  describe('GET /auth/me', () => {
    describe('successful profile retrieval', () => {
      it('should return user profile without sensitive data', async () => {
        const result = await controller.getCurrentUser(mockUser as User);

        expect(result).toHaveProperty('id');
        expect(result).toHaveProperty('email');
        expect(result).toHaveProperty('name');
        expect(result).toHaveProperty('provider');
        expect(result).toHaveProperty('emailVerified');
        expect(result).toHaveProperty('credits');
        expect(result).not.toHaveProperty('passwordHash');
      });
    });
  });

  // OAuth guards are currently disabled in auth.controller.ts
  // Re-enable these tests when GoogleAuthGuard/GitHubAuthGuard are active
  describe.skip('GET /auth/google', () => {
    it('should initiate Google OAuth flow (handled by guard)', async () => {
      await expect((controller as any).googleAuth()).resolves.toBeUndefined();
    });
  });

  describe.skip('GET /auth/google/callback', () => {
    it('should redirect to frontend with tokens', async () => {
      // Skipped: OAuth guards disabled
    });
  });

  describe.skip('GET /auth/github', () => {
    it('should initiate GitHub OAuth flow (handled by guard)', async () => {
      // Skipped: OAuth guards disabled
    });
  });

  describe.skip('GET /auth/github/callback', () => {
    it('should redirect to frontend with tokens', async () => {
      // Skipped: OAuth guards disabled
    });
  });
});
