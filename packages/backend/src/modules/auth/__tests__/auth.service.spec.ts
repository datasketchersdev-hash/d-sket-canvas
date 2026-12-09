import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { QueryFailedError } from 'typeorm';
import { UnauthorizedException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as bcrypt from 'bcrypt';

import { AuthService } from '../auth.service';
import { User, AuthProvider } from '../../../entities/user.entity';
import { AUTH_USER_REPOSITORY, SESSION_REPOSITORY } from '../repositories';
import { TRANSACTION_MANAGER } from '../../../common/database';
import { RedisConfigService } from '../../../common/config/redis.config';
import { CacheService } from '../../../common/cache';

// Mock bcrypt
jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

/**
 * AuthService Unit Tests
 *
 * These tests cover all authentication business logic including:
 * - User validation
 * - User registration
 * - Token generation
 * - Token refresh
 * - Password hashing
 * - OAuth validation
 */
describe('AuthService', () => {
  let service: AuthService;
  let jwtService: JwtService;

  // Mock Redis client
  const mockPipeline = {
    get: jest.fn().mockReturnThis(),
    del: jest.fn().mockReturnThis(),
    setex: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };

  const mockRedisClient = {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    eval: jest.fn(),
    pipeline: jest.fn().mockReturnValue(mockPipeline),
  };

  // Mock data
  const mockUser: Partial<User> = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
    passwordHash: '$2b$12$hashedpassword',
    provider: AuthProvider.LOCAL,
    emailVerified: false,
    credits: 100,
    avatar: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const config = new ConfigService({
    jwt: {
      secret: 'test-secret-key',
      refreshSecret: 'test-refresh-secret',
      expiresIn: '15m',
      refreshExpiresIn: '7d',
    },
  });

  const mockRedisConfigService = {
    getClient: jest.fn().mockReturnValue(mockRedisClient),
  };

  const mockUserRepository = {
    findById: jest.fn(),
    findByIdWithPassword: jest.fn(),
    findByEmailWithPassword: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };

  const mockSessionRepository = {
    findOne: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
    clearRefreshHash: jest.fn(),
  };

  const mockManagerFindOneBy = jest.fn();
  const mockManagerCreate = jest.fn();
  const mockManagerUpdate = jest.fn();
  const transaction = {
    query: jest.fn(),
    getRepository: () => ({
      findOneBy: mockManagerFindOneBy,
      create: mockManagerCreate,
      update: mockManagerUpdate,
    }),
  };
  const mockTxManager = {
    run: jest.fn(async (callback: (tx: typeof transaction) => Promise<User>) => callback(transaction)),
  };

  beforeEach(async () => {
    mockSessionRepository.findOne.mockResolvedValue(null);
    mockUserRepository.create.mockResolvedValue(mockUser);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: new JwtService() },
        { provide: AUTH_USER_REPOSITORY, useValue: mockUserRepository },
        { provide: SESSION_REPOSITORY, useValue: mockSessionRepository },
        {
          provide: RedisConfigService,
          useValue: mockRedisConfigService,
        },
        {
          provide: CacheService,
          useValue: {
            get: jest.fn().mockResolvedValue(null),
            set: jest.fn().mockResolvedValue(undefined),
            del: jest.fn().mockResolvedValue(undefined),
            getTtl: jest.fn().mockReturnValue(300),
            getOrSet: jest.fn().mockImplementation((_key: string, fn: () => any) => fn()),
            invalidateCanvas: jest.fn().mockResolvedValue(undefined),
            invalidateCanvasList: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: EventEmitter2,
          useValue: { emit: jest.fn(), on: jest.fn(), removeListener: jest.fn(), off: jest.fn() },
        },
        {
          provide: TRANSACTION_MANAGER,
          useValue: mockTxManager,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('validateUser', () => {
    it('should return user when credentials are valid', async () => {
      mockUserRepository.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.validateUser('test@example.com', 'password123');

      expect(result).toBeDefined();
      expect(result?.email).toBe('test@example.com');
    });

    it('should return null when user is not found', async () => {
      mockUserRepository.findByEmailWithPassword.mockResolvedValue(null);

      const result = await service.validateUser('nonexistent@example.com', 'password123');

      expect(result).toBeNull();
    });

    it('should return null when password is incorrect', async () => {
      mockUserRepository.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validateUser('test@example.com', 'wrongpassword');

      expect(result).toBeNull();
    });

    it('should return null when user has no password hash', async () => {
      const userWithoutPassword = { ...mockUser, passwordHash: null };
      mockUserRepository.findByEmailWithPassword.mockResolvedValue(userWithoutPassword);

      const result = await service.validateUser('test@example.com', 'password123');

      expect(result).toBeNull();
    });
  });

  describe('register', () => {
    const registerDto = {
      email: 'new@example.com',
      password: 'Password123!',
      name: 'New User',
    };

    it('should create a new user and return tokens', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newhashedpassword');

      const result = await service.register(registerDto);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result).toHaveProperty('user');
      expect(mockUserRepository.create).toHaveBeenCalled();
    });

    it('should set speechLanguage from Accept-Language header (ko-KR → KO)', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newhashedpassword');

      await service.register(registerDto, 'ko-KR,ko;q=0.9,en;q=0.8');

      const createCall = mockUserRepository.create.mock.calls[0][0];
      expect(createCall.speechLanguage).toBe('ko');
    });

    it('should set speechLanguage EN for en-US Accept-Language', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newhashedpassword');

      await service.register(registerDto, 'en-US,en;q=0.9');

      const createCall = mockUserRepository.create.mock.calls[0][0];
      expect(createCall.speechLanguage).toBe('en');
    });

    it('should default to KO when no Accept-Language provided', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newhashedpassword');

      await service.register(registerDto);

      const createCall = mockUserRepository.create.mock.calls[0][0];
      expect(createCall.speechLanguage).toBe('ko');
    });

    it('should throw ConflictException when email already exists (DB unique constraint)', async () => {
      const pgUniqueError = new QueryFailedError(
        'INSERT ...',
        [],
        new Error('duplicate key'),
      ) as any;
      pgUniqueError.code = '23505';
      mockUserRepository.create.mockRejectedValueOnce(pgUniqueError);

      await expect(service.register(registerDto)).rejects.toThrow(ConflictException);
    });

    it('should lowercase email before saving', async () => {
      const upperCaseEmail = { ...registerDto, email: 'NEW@EXAMPLE.COM' };
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newhashedpassword');

      await service.register(upperCaseEmail);

      expect(mockUserRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new@example.com',
        }),
      );
    });
  });

  describe('login', () => {
    it('should return tokens and user info on successful login', async () => {

      const result = await service.login(mockUser as User);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user).toHaveProperty('id');
      expect(result.user).toHaveProperty('email');
      expect(result.user).toHaveProperty('name');
    });
  });

  describe('refreshTokens', () => {
    const userId = 'user-123';
    let token: string;
    let storedHash: string;

    beforeEach(async () => {
      token = (await service.generateTokens(mockUser as User)).refreshToken;
      storedHash = 'sha256:' + createHash('sha256').update(token).digest('hex');
      mockUserRepository.findById.mockResolvedValue(mockUser);
      mockPipeline.exec.mockResolvedValue([[null, null], [null, storedHash]]);
      mockRedisClient.eval.mockResolvedValue(1);
    });

    it('rotates the current token, persisting the full digest in Redis and the fallback repository', async () => {
      const result = await service.refreshTokens(userId, token);
      const newDigest = 'sha256:' + createHash('sha256').update(result.refreshToken).digest('hex');
      const revokedKey = 'blacklist:' + createHash('sha256').update(token).digest('hex');
      expect(new Set([token, result.refreshToken]).size).toBe(2);
      expect(mockPipeline.get).toHaveBeenCalledWith(revokedKey);
      expect(mockPipeline.get).toHaveBeenCalledWith('refresh_token:' + userId);
      expect(mockRedisClient.eval).toHaveBeenCalledWith(
        expect.any(String), 2, revokedKey, 'refresh_token:' + userId, storedHash, newDigest, 7 * 86400,
      );
      expect(mockSessionRepository.create).toHaveBeenLastCalledWith(expect.objectContaining({ refreshTokenHash: newDigest }));
    });

    it('upgrades a legacy session from the database when Redis has no current hash', async () => {
      const realBcrypt = jest.requireActual<typeof bcrypt>('bcrypt');
      const legacyToken = jwtService.sign({ sub: userId, email: mockUser.email }, {
        secret: config.getOrThrow('jwt.refreshSecret'), expiresIn: '7d',
      });
      const legacyHash = await realBcrypt.hash(legacyToken, 4);
      (bcrypt.compare as jest.Mock).mockImplementationOnce(realBcrypt.compare);
      mockSessionRepository.findOne.mockResolvedValue({ id: 'session-1', refreshTokenHash: legacyHash });
      mockPipeline.exec.mockResolvedValue([[null, null], [null, null]]);

      const result = await service.refreshTokens(userId, legacyToken);

      const digest = 'sha256:' + createHash('sha256').update(result.refreshToken).digest('hex');
      expect(bcrypt.compare).toHaveBeenCalledWith(legacyToken, legacyHash);
      expect(mockSessionRepository.update).toHaveBeenCalledWith('session-1', expect.objectContaining({ refreshTokenHash: digest }));
    });

    it('rejects a token missing from both Redis and the fallback database', async () => {
      mockPipeline.exec.mockResolvedValue([[null, null], [null, null]]);
      await expect(service.refreshTokens(userId, token)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a token that does not match the current digest', async () => {
      await expect(service.refreshTokens(userId, 'different-token')).rejects.toThrow(UnauthorizedException);
      expect(mockRedisClient.eval).not.toHaveBeenCalled();
    });

    it('rejects a token for a missing user', async () => {
      mockUserRepository.findById.mockResolvedValue(null);
      await expect(service.refreshTokens(userId, token)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a token already marked revoked', async () => {
      mockPipeline.exec.mockResolvedValue([[null, '1'], [null, storedHash]]);
      await expect(service.refreshTokens(userId, token)).rejects.toThrow(UnauthorizedException);
      expect(mockRedisClient.eval).not.toHaveBeenCalled();
    });

    it('rejects a refresh when the token lookup is unavailable', async () => {
      mockPipeline.exec.mockResolvedValue(null);
      await expect(service.refreshTokens(userId, token)).rejects.toThrow(UnauthorizedException);
    });

    it('does not issue a second pair when simultaneous rotations contend for the same digest', async () => {
      mockRedisClient.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
      const results = await Promise.allSettled([
        service.refreshTokens(userId, token),
        service.refreshTokens(userId, token),
      ]);
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
      expect(results).toContainEqual({ status: 'rejected', reason: expect.any(UnauthorizedException) });
    });
  });

  describe('logout', () => {
    it('revokes the access token and removes only the submitted refresh credential', async () => {
      const userId = mockUser.id!;
      const tokens = await service.generateTokens(mockUser as User);
      const accessHash = createHash('sha256').update(tokens.accessToken).digest('hex');
      const refreshHash = createHash('sha256').update(tokens.refreshToken).digest('hex');

      await service.logout(userId, tokens.accessToken, tokens.refreshToken);

      expect(mockRedisClient.setex).toHaveBeenCalledWith('blacklist:' + accessHash, expect.any(Number), '1');
      expect(mockRedisClient.eval).toHaveBeenCalledWith(
        expect.any(String), 2, 'blacklist:' + refreshHash, 'refresh_token:' + userId,
        expect.any(Number), 'sha256:' + refreshHash,
      );
      expect(mockSessionRepository.clearRefreshHash).toHaveBeenCalledWith(userId, 'sha256:' + refreshHash);
    });
  });

  describe('validateOAuthUser', () => {
    const oauthProfile = {
      providerId: 'google-123',
      email: 'oauth@example.com',
      name: 'OAuth User',
      avatar: 'https://example.com/avatar.jpg',
    };

    // Reset manager mocks before each OAuth test
    beforeEach(() => {
      mockManagerFindOneBy.mockReset();
      mockManagerCreate.mockReset();
      mockManagerUpdate.mockReset();
    });

    it('should return existing user when found by providerId (via transaction lock)', async () => {
      const existingOAuthUser = {
        ...mockUser,
        provider: AuthProvider.GOOGLE,
        providerId: 'google-123',
      };
      // First lookup: find by providerId → hit
      mockManagerFindOneBy.mockResolvedValueOnce(existingOAuthUser);
      mockManagerUpdate.mockResolvedValueOnce(undefined);

      const result = await service.validateOAuthUser(oauthProfile, AuthProvider.GOOGLE);

      expect(result).toBeDefined();
      expect(mockManagerUpdate).toHaveBeenCalledWith(
        existingOAuthUser.id,
        expect.objectContaining({ lastLoginAt: expect.any(Date) }),
      );
    });

    it('should create new user when not found (via transaction lock)', async () => {
      // First lookup: find by providerId → miss
      // Second lookup: find by email → miss
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      mockManagerCreate.mockResolvedValue(mockUser);

      const result = await service.authenticateOAuthUser(oauthProfile, AuthProvider.GOOGLE, { termsVersion: '2026-12-08' });

      expect(result.createdAccount).toBe(true);
      expect(mockManagerCreate).toHaveBeenCalledWith(expect.objectContaining({
        preferences: { termsAcceptance: { version: '2026-12-08', acceptedAt: expect.any(String) } },
      }));
    });

    it('does not create a Google account without terms acceptance', async () => {
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      await expect(service.validateOAuthUser(oauthProfile, AuthProvider.GOOGLE)).rejects.toThrow(UnauthorizedException);
      expect(mockManagerCreate).not.toHaveBeenCalled();
    });

    it('does not link solely by matching a Google and local email', async () => {
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(mockUser);
      await expect(service.validateOAuthUser(oauthProfile, AuthProvider.GOOGLE)).rejects.toThrow(UnauthorizedException);
      expect(mockManagerUpdate).not.toHaveBeenCalled();
    });

    it('should link accounts when email exists with different provider (account linking, via transaction lock)', async () => {
      const localUser = { ...mockUser, provider: AuthProvider.LOCAL, providerId: null };
      // First lookup: find by providerId → miss
      // Second lookup: find by email → hit (local account)
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(localUser);
      mockManagerUpdate.mockResolvedValueOnce(undefined);

      const { user: result, createdAccount } = await service.authenticateOAuthUser(oauthProfile, AuthProvider.GOOGLE, {
        authenticatedLocalUserId: localUser.id!,
      });

      expect(result.id).toBe(localUser.id);
      expect(createdAccount).toBe(false);
      expect(mockManagerUpdate).toHaveBeenCalledWith(
        localUser.id,
        expect.objectContaining({ provider: AuthProvider.GOOGLE, providerId: oauthProfile.providerId, emailVerified: true }),
      );
      expect(mockManagerUpdate.mock.calls[0][1]).not.toHaveProperty('passwordHash');
      expect(result.providerId).toBe(oauthProfile.providerId);
    });

    it('should emit user.registered event after transaction commits for new users', async () => {
      const newUser = { ...mockUser, id: 'new-user-id' };
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      mockManagerCreate.mockResolvedValue(newUser);

      const eventEmitter = service['eventEmitter'] as jest.Mocked<EventEmitter2>;

      await service.authenticateOAuthUser(
        { ...oauthProfile, referralCode: 'REF123' },
        AuthProvider.GOOGLE,
        { termsVersion: '2026-12-08' },
      );

      expect(eventEmitter.emit).toHaveBeenCalledWith('user.registered', {
        userId: newUser.id,
        referralCode: 'REF123',
      });
    });

    it('should NOT emit user.registered for existing users', async () => {
      const existingOAuthUser = {
        ...mockUser,
        provider: AuthProvider.GOOGLE,
        providerId: 'google-123',
      };
      mockManagerFindOneBy.mockResolvedValueOnce(existingOAuthUser);
      mockManagerUpdate.mockResolvedValueOnce(undefined);

      const eventEmitter = service['eventEmitter'] as jest.Mocked<EventEmitter2>;

      await service.validateOAuthUser(oauthProfile, AuthProvider.GOOGLE);

      expect(eventEmitter.emit).not.toHaveBeenCalledWith('user.registered', expect.anything());
    });

    it('#1007: entire flow runs inside a single transaction with provider and email locks', async () => {
      mockManagerFindOneBy
        .mockResolvedValueOnce(null) // providerId miss
        .mockResolvedValueOnce(null); // email miss
      mockManagerCreate.mockResolvedValue(mockUser);

      await service.authenticateOAuthUser(oauthProfile, AuthProvider.GOOGLE, { termsVersion: '2026-12-08' });

      expect(mockTxManager.run).toHaveBeenCalledTimes(1);
      expect(transaction.query).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_xact_lock'), [oauthProfile.providerId]);
      expect(transaction.query).toHaveBeenNthCalledWith(2, expect.stringContaining('pg_advisory_xact_lock'), [oauthProfile.email]);
    });

    it('reuses the user on a subsequent callback from the same provider account', async () => {
      // Simulate: first callback creates the user; when the second callback runs
      // (also inside the transaction) its lookup by providerId finds the user.
      const newUser = { ...mockUser, provider: AuthProvider.GOOGLE, providerId: 'google-123' };

      // First call: both lookups miss → creates user
      mockManagerFindOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
      mockManagerCreate.mockResolvedValue(newUser);

      await service.authenticateOAuthUser(oauthProfile, AuthProvider.GOOGLE, { termsVersion: '2026-12-08' });

      // Second call: lookup by providerId hits → updates, no duplicate create
      mockManagerFindOneBy.mockResolvedValueOnce(newUser);
      mockManagerUpdate.mockResolvedValueOnce(undefined);

      const result = await service.validateOAuthUser(oauthProfile, AuthProvider.GOOGLE);

      expect(result).toBeDefined();
      expect(mockManagerCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe('generateTokens', () => {
    it('issues unique signed JWTs for two logins during the same second', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-02T03:04:05Z'));
      try {
        const first = await service.generateTokens(mockUser as User);
        const second = await service.generateTokens(mockUser as User);
        const accessPayloads = [first, second].map(pair =>
          jwtService.verify(pair.accessToken, { secret: config.getOrThrow('jwt.secret') }),
        );
        const refreshPayloads = [first, second].map(pair =>
          jwtService.verify(pair.refreshToken, { secret: config.getOrThrow('jwt.refreshSecret') }),
        );
        const payloads = [...accessPayloads, ...refreshPayloads];
        expect(new Set(payloads.map(payload => payload.iat)).size).toBe(1);
        expect(new Set(payloads.map(payload => payload.jti)).size).toBe(4);
        expect(payloads.every(payload => payload.sub === mockUser.id && payload.email === mockUser.email)).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('hashPassword', () => {
    it('should hash password with bcrypt', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$hashedpassword');

      const result = await service.hashPassword('Password123!');

      expect(result).toBeDefined();
      expect(bcrypt.hash).toHaveBeenCalledWith('Password123!', 12);
    });
  });

  describe('comparePassword', () => {
    it('should return true for matching password', async () => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.comparePassword('password', '$2b$12$hashedpassword');

      expect(result).toBe(true);
    });

    it('should return false for non-matching password', async () => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.comparePassword('wrongpassword', '$2b$12$hashedpassword');

      expect(result).toBe(false);
    });
  });

  describe('getUserById', () => {
    it('should return user when found', async () => {
      mockUserRepository.findById.mockResolvedValue(mockUser);

      const result = await service.getUserById('user-123');

      expect(result).toBeDefined();
      expect(result?.id).toBe('user-123');
    });

    it('should return null when user not found', async () => {
      mockUserRepository.findById.mockResolvedValue(null);

      const result = await service.getUserById('nonexistent');

      expect(result).toBeNull();
    });
  });

  // ── changePassword (#116) ──────────────────────────────────────────────────

  describe('changePassword', () => {
    it('changes password for a LOCAL user with correct current password', async () => {
      mockUserRepository.findByIdWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock)
        .mockResolvedValueOnce(true) // currentPassword correct
        .mockResolvedValueOnce(false); // newPassword ≠ current
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$12$newHash');
      mockUserRepository.update.mockResolvedValue({});

      await expect(
        service.changePassword('user-123', 'CurrentPass123', 'NewPass456'),
      ).resolves.toBeUndefined();

      expect(mockUserRepository.update).toHaveBeenCalledWith('user-123', {
        passwordHash: '$2b$12$newHash',
      });
    });

    it('throws UnauthorizedException when user is not found', async () => {
      mockUserRepository.findByIdWithPassword.mockResolvedValue(null);

      await expect(service.changePassword('bad-id', 'any', 'any')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException for OAuth (non-LOCAL) user', async () => {
      mockUserRepository.findByIdWithPassword.mockResolvedValue({ ...mockUser, provider: AuthProvider.GOOGLE, passwordHash: null });

      await expect(service.changePassword('user-123', 'any', 'any')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException when current password is wrong', async () => {
      mockUserRepository.findByIdWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValueOnce(false); // wrong current

      await expect(service.changePassword('user-123', 'WrongPass', 'NewPass456')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws UnauthorizedException when new password equals current password', async () => {
      mockUserRepository.findByIdWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock)
        .mockResolvedValueOnce(true) // currentPassword correct
        .mockResolvedValueOnce(true); // newPassword === current

      await expect(
        service.changePassword('user-123', 'SamePass123', 'SamePass123'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
