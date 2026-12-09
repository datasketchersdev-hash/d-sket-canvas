import {
  Injectable,
  Inject,
  Logger,
  UnauthorizedException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { MoreThan } from 'typeorm';
import { isDuplicateKeyError } from '../../common/errors';
import { ITransactionManager, TRANSACTION_MANAGER } from '../../common/database';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import Redis from 'ioredis';

import { User, AuthProvider } from '../../entities/user.entity';
import { inferSpeechLanguage } from './utils/locale.utils';
import { googleTermsVersion } from './google-redirect.utils';
import { Session } from '../../entities/session.entity';
import { RedisConfigService } from '../../common/config/redis.config';
import { RegisterDto } from './dto/register.dto';
import { TokensDto, AuthResponseDto } from './dto/tokens.dto';
import type { JwtPayload } from './strategies/jwt.strategy';
import { blacklistKey } from './token-revocation';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CacheService, CacheKeys } from '../../common/cache';
import { IAuthUserRepository, ISessionRepository, AUTH_USER_REPOSITORY, SESSION_REPOSITORY } from './repositories';

const ROTATE_REFRESH_TOKEN = `
  if redis.call('EXISTS', KEYS[1]) == 1
     or (redis.call('GET', KEYS[2]) or '') ~= ARGV[1] then
    return 0
  end
  redis.call('SETEX', KEYS[1], ARGV[3], '1')
  redis.call('SETEX', KEYS[2], ARGV[3], ARGV[2])
  return 1
`;

/**
 * OAuth User Profile interface
 */
export interface OAuthUserProfile {
  providerId: string;
  email: string;
  name: string;
  avatar: string | null;
  /** Optional referral code passed via OAuth state/query param */
  referralCode?: string | undefined;
  /** Locale string from provider profile or browser Accept-Language (e.g. "ko", "en-US") */
  locale?: string | undefined;
}

interface GoogleCompletion {
  termsVersion?: string;
  authenticatedLocalUserId?: string;
}

/**
 * Authentication Service
 *
 * Handles all authentication-related business logic including:
 * - User registration and login
 * - Password hashing and validation
 * - JWT token generation and refresh
 * - OAuth user validation
 * - Token blacklisting for logout
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly redis: Redis;

  // Redis key prefixes
  private readonly REFRESH_TOKEN_PREFIX = 'refresh_token:';

  // Token expiration times in seconds
  private readonly REFRESH_TOKEN_EXPIRY = 7 * 24 * 60 * 60; // 7 days

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepository: IAuthUserRepository,
    @Inject(SESSION_REPOSITORY)
    private readonly sessionRepository: ISessionRepository,
    private readonly redisConfigService: RedisConfigService,
    private readonly cacheService: CacheService,
    private readonly eventEmitter: EventEmitter2,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: ITransactionManager,
  ) {
    this.redis = this.redisConfigService.getClient();
  }

  /**
   * Validate user credentials for local authentication
   * @param email - User email
   * @param password - User password
   * @returns User object if valid, null otherwise
   */
  async validateUser(email: string, password: string): Promise<User | null> {

    // Find user with password hash (normally excluded from queries)
    const user = await this.userRepository.findByEmailWithPassword(email);

    if (!user) {
      // WARN — failed login attempt (audit-relevant; possible enumeration)
      this.logger.warn('[auth] login failed: reason=user_not_found');
      return null;
    }

    if (!user.passwordHash) {
      // OAuth-only account being targeted with a password attempt
      this.logger.warn(
        `[auth] login failed: reason=no_password_set userId=${user.id} provider=${user.provider}`,
      );
      return null;
    }

    const isPasswordValid = await this.comparePassword(password, user.passwordHash);

    if (!isPasswordValid) {
      // WARN — auth failure must be visible in prod for security monitoring
      this.logger.warn(
        `[auth] login failed: reason=invalid_password userId=${user.id}`,
      );
      return null;
    }

    // Update last login time
    await this.userRepository.update(user.id, { lastLoginAt: new Date() });

    // INFO — successful authentication (audit trail)
    this.logger.log(`[auth] login success: userId=${user.id}`);
    return user;
  }

  /**
   * Register a new user with email and password
   * @param dto - Registration data
   * @returns Auth response with tokens and user info
   * @throws ConflictException if email already exists
   */
  async register(dto: RegisterDto, acceptLanguage?: string): Promise<AuthResponseDto> {

    // Hash password before the transaction to avoid holding DB conn during bcrypt
    const passwordHash = await this.hashPassword(dto.password);

    try {
      // #674: Let the DB unique constraint reject duplicates atomically.
      // The error is caught and mapped to ConflictException below.
      const user = await this.userRepository.create({
        email: dto.email.toLowerCase(),
        name: dto.name,
        passwordHash,
        provider: AuthProvider.LOCAL,
        emailVerified: false,
        preferences: {},
        speechLanguage: inferSpeechLanguage(acceptLanguage),
      });

      this.logger.log(`[auth] register success: userId=${user.id}`);

      // Notify ReferralService (and any other listeners) about the new registration.
      // Emitted async — referral processing failures must NOT break signup.
      this.eventEmitter.emit('user.registered', {
        userId: user.id,
        referralCode: dto.referralCode ?? null,
      });

      // Cache user profile
      await this.cacheService.set(
        CacheKeys.userProfile(user.id),
        user,
        this.cacheService.getTtl('userProfile'),
      );

      // Generate tokens
      const tokens = await this.generateTokens(user);

      return {
        ...tokens,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          avatar: user.avatar,
        },
      };
    } catch (error) {
      // #674: PostgreSQL unique_violation (23505) → 409 Conflict
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('User with this email already exists');
      }
      this.logger.error('[auth] register failed');
      throw new InternalServerErrorException('Failed to register user');
    }
  }

  /**
   * Login user and generate tokens
   * @param user - Validated user object
   * @returns Auth response with tokens and user info
   */
  async login(user: User): Promise<AuthResponseDto> {
    this.logger.log(
      `[auth] login: userId=${user.id} provider=${user.provider}`,
    );

    const tokens = await this.generateTokens(user);

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
      },
    };
  }

  /**
   * Refresh access and refresh tokens
   * Uses atomic Redis operations to prevent race conditions
   * @param userId - User ID
   * @param refreshToken - Current refresh token
   * @returns New token pair
   * @throws UnauthorizedException if refresh token is invalid
   */
  async refreshTokens(userId: string, refreshToken: string): Promise<TokensDto> {
    this.logger.log(`[auth] token refresh start: userId=${userId}`);

    const refreshTokenKey = `${this.REFRESH_TOKEN_PREFIX}${userId}`;
    const oldTokenKey = blacklistKey(refreshToken);

    // Read both values together; the rotation checks them again before committing.
    const pipeline = this.redis.pipeline();
    pipeline.get(oldTokenKey);
    pipeline.get(refreshTokenKey);
    const results = await pipeline.exec();

    if (!results) {
      throw new UnauthorizedException('Failed to verify token');
    }

    const [blacklistResult, storedHashResult] = results;
    if (!blacklistResult || blacklistResult[0] || !storedHashResult || storedHashResult[0]) {
      throw new UnauthorizedException('Failed to verify token');
    }
    const isBlacklisted = blacklistResult[1] !== null;
    const cachedHash = storedHashResult[1] as string | null;
    let storedHash = cachedHash;

    if (isBlacklisted) {
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (!storedHash) {
      // Redis miss (e.g. after server/Redis restart) → try DB fallback
      this.logger.warn(`Redis miss for refresh token: userId=${userId} — attempting DB fallback`);
      storedHash = await this.getRefreshHashFromDb(userId);
      if (!storedHash) {
        throw new UnauthorizedException('Refresh token not found');
      }
    }

    if (!(await this.matchesRefreshToken(refreshToken, storedHash))) {
      this.logger.warn(`Refresh token hash mismatch for userId=${userId}`);
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Get user
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Generate new tokens first
    const tokens = await this.generateTokensAtomic(user, oldTokenKey, cachedHash);

    this.logger.log(`[auth] token refresh success: userId=${userId}`);
    return tokens;
  }

  /**
   * #1030: Shared JWT signing logic — avoid duplicating payload/sign/hash in
   * generateTokens and generateTokensAtomic.
   */
  private signJwtPair(
    user: User,
  ): { accessToken: string; refreshToken: string; refreshTokenHash: string } {
    const payload: JwtPayload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload, {
      jwtid: crypto.randomUUID(),
      secret: this.configService.getOrThrow<string>('jwt.secret'),
      expiresIn: this.configService.get<string>('jwt.expiresIn', '15m'),
    });
    const refreshToken = this.jwtService.sign(payload, {
      jwtid: crypto.randomUUID(),
      secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
      expiresIn: this.configService.get<string>('jwt.refreshExpiresIn', '7d'),
    });
    const refreshTokenHash = this.refreshTokenDigest(refreshToken);
    return { accessToken, refreshToken, refreshTokenHash };
  }

  private refreshTokenDigest(token: string): string {
    return 'sha256:' + crypto.createHash('sha256').update(token).digest('hex');
  }

  private async matchesRefreshToken(token: string, storedHash: string): Promise<boolean> {
    if (!storedHash.startsWith('sha256:')) {
      // Existing sessions use bcrypt(raw JWT) until their first rotation.
      return bcrypt.compare(token, storedHash);
    }
    const expected = Buffer.from(storedHash);
    const actual = Buffer.from(this.refreshTokenDigest(token));
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  private async generateTokensAtomic(
    user: User,
    oldTokenBlacklistKey: string,
    cachedHash: string | null,
  ): Promise<TokensDto> {
    const { accessToken, refreshToken, refreshTokenHash } = this.signJwtPair(user);
    const refreshTokenKey = `${this.REFRESH_TOKEN_PREFIX}${user.id}`;
    const rotated = await this.redis.eval(
      ROTATE_REFRESH_TOKEN, 2, oldTokenBlacklistKey, refreshTokenKey,
      cachedHash ?? '', refreshTokenHash, this.REFRESH_TOKEN_EXPIRY,
    );
    if (rotated !== 1) throw new UnauthorizedException('Refresh token is no longer current');

    // DB fallback: update Session with new hash
    await this.upsertSessionRefreshHash(user.id, refreshTokenHash);

    return { accessToken, refreshToken };
  }

  /** Revoke the exact credentials presented by this session. */
  async logout(userId: string, accessToken: string, refreshToken?: string): Promise<void> {
    // Passport already checked the access signature and expiration.
    const access = this.jwtService.decode<JwtPayload>(accessToken);
    if (!access?.exp || access.sub !== userId) throw new UnauthorizedException('Invalid access token');

    if (refreshToken) {
      let refresh: JwtPayload | undefined;
      try {
        refresh = this.jwtService.verify<JwtPayload>(refreshToken, {
          secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
        });
      } catch {
        // An expired refresh token should not prevent signing out of the current access token.
      }
      if (refresh?.sub === userId && refresh.exp) {
        const digest = this.refreshTokenDigest(refreshToken);
        await this.sessionRepository.clearRefreshHash(userId, digest);
        await this.redis.eval(
          `redis.call('SET', KEYS[1], '1', 'EX', ARGV[1])
           if redis.call('GET', KEYS[2]) == ARGV[2] then redis.call('DEL', KEYS[2]) end
           return 1`,
          2, blacklistKey(refreshToken), this.REFRESH_TOKEN_PREFIX + userId,
          Math.max(1, refresh.exp - Math.floor(Date.now() / 1000)), digest,
        );
      }
    }

    const key = blacklistKey(accessToken);
    await this.redis.setex(key, Math.max(1, access.exp - Math.floor(Date.now() / 1000)), '1');
    this.eventEmitter.emit('auth.access.revoked', { key });
    this.logger.log(`[auth] logout success: userId=${userId}`);
  }

  /**
   * Validate OAuth user and create/update account
   * @param profile - OAuth user profile
   * @param provider - OAuth provider (google, github)
   * @returns User object
   *
   * @remarks
   * Uses ITransactionManager with advisory locks to prevent TOCTOU race
   * conditions (#1007). Advisory locks replace pessimistic_write which
   * cannot be combined with joins/aggregates in PostgreSQL.
   */
  async getGoogleAccountStep(profile: OAuthUserProfile): Promise<'login' | 'signup' | 'link'> {
    if (await this.userRepository.findOne({ where: { provider: AuthProvider.GOOGLE, providerId: profile.providerId } })) {
      return 'login';
    }
    const byEmail = await this.userRepository.findOne({ where: { email: profile.email.toLowerCase() } });
    if (!byEmail) return 'signup';
    if (byEmail.provider === AuthProvider.LOCAL) return 'link';
    throw new UnauthorizedException('Sign in with your existing account');
  }

  async validateOAuthUser(profile: OAuthUserProfile, provider: AuthProvider): Promise<User> {
    return (await this.authenticateOAuthUser(profile, provider)).user;
  }

  async authenticateOAuthUser(
    profile: OAuthUserProfile,
    provider: AuthProvider,
    completion?: GoogleCompletion,
  ): Promise<{ user: User; createdAccount: boolean }> {
    this.logger.log(`[auth] oauth validate start: provider=${provider}`);

    // #1007: Wrap the entire find-or-create sequence in a transaction with
    // advisory locks to eliminate the TOCTOU race condition where
    // two concurrent OAuth callbacks for the same email/providerId could both
    // pass the "user not found" checks and then race to INSERT, causing a
    // duplicate-key error or silently creating duplicate accounts.
    let registeredUserId: string | undefined;
    let referralCode: string | undefined;

    const email = profile.email.toLowerCase();

    // #1062: Explicit return type prevents TypeScript inferring a union/undefined type
    const user = await this.txManager.run(async (tx): Promise<User> => {
      const userRepo = tx.getRepository(User);

      // Advisory lock on providerId — serializes concurrent OAuth callbacks
      // for the same provider account (replaces setLock('pessimistic_write'))
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [profile.providerId]);

      // 1. Try to find by providerId
      const byProviderId = await userRepo.findOneBy({ provider, providerId: profile.providerId });

      if (byProviderId) {
        const updates: Partial<User> = { lastLoginAt: new Date() };
        if (profile.name && byProviderId.name !== profile.name) updates.name = profile.name;
        if (profile.avatar && byProviderId.avatar !== profile.avatar)
          updates.avatar = profile.avatar;

        await userRepo.update(byProviderId.id, updates);
        this.logger.log(
          `[auth] oauth login: userId=${byProviderId.id} provider=${provider}`,
        );
        return { ...byProviderId, ...updates } as User;
      }

      // Advisory lock on email — serializes concurrent account-link + create races
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);

      // 2. Find by email
      const byEmail = await userRepo.findOneBy({ email });

      if (byEmail) {
        if (provider === AuthProvider.GOOGLE && (
          byEmail.provider !== AuthProvider.LOCAL || byEmail.id !== completion?.authenticatedLocalUserId
        )) {
          throw new UnauthorizedException('Sign in with your existing account before linking Google');
        }
        if (byEmail.provider !== provider) {
          // Link OAuth provider to existing account
          const updates: Partial<User> = {
            ...(provider === AuthProvider.GOOGLE ? { provider } : {}),
            providerId: profile.providerId,
            emailVerified: true,
            lastLoginAt: new Date(),
          };
          if (profile.avatar && !byEmail.avatar) updates.avatar = profile.avatar;

          await userRepo.update(byEmail.id, updates);
          this.logger.log(
            `[auth] oauth account linked: userId=${byEmail.id} from=${byEmail.provider} to=${provider}`,
          );
          return { ...byEmail, ...updates } as User;
        }
        // Same provider but different providerId — update existing
        await userRepo.update(byEmail.id, { lastLoginAt: new Date() });
        return { ...byEmail, lastLoginAt: new Date() } as User;
      }

      // 3. Create new user (locks guarantee no concurrent INSERT for same email/providerId)
      const termsVersion = googleTermsVersion(this.configService);
      if (provider === AuthProvider.GOOGLE && completion?.termsVersion !== termsVersion) {
        throw new UnauthorizedException('Accept the current Canvas terms before creating an account');
      }
      const newUser = await userRepo.create({
        email,
        name: profile.name,
        avatar: profile.avatar,
        provider,
        providerId: profile.providerId,
        emailVerified: true,
        preferences: provider === AuthProvider.GOOGLE
          ? { termsAcceptance: { version: termsVersion, acceptedAt: new Date().toISOString() } }
          : {},
        speechLanguage: inferSpeechLanguage(profile.locale),
      });

      this.logger.log(
        `[auth] oauth user created: userId=${newUser.id} provider=${provider}`,
      );

      // Track for post-commit event (cannot emit inside transaction — may roll back)
      registeredUserId = newUser.id;
      referralCode = profile.referralCode;

      return newUser;
    });

    // #375: Emit user.registered AFTER transaction commits so ReferralService
    // can safely read the persisted user row.
    if (registeredUserId) {
      this.eventEmitter.emit('user.registered', {
        userId: registeredUserId,
        referralCode: referralCode ?? null,
      });
    }

    return { user, createdAccount: Boolean(registeredUserId) };
  }

  /**
   * Generate access and refresh tokens for user
   * @param user - User object
   * @returns Token pair
   */
  async generateTokens(user: User): Promise<TokensDto> {
    const { accessToken, refreshToken, refreshTokenHash } = this.signJwtPair(user);

    // Store refresh token hash in Redis (primary) + DB (fallback)
    try {
      await this.redis.setex(
        `${this.REFRESH_TOKEN_PREFIX}${user.id}`,
        this.REFRESH_TOKEN_EXPIRY,
        refreshTokenHash,
      );
    } catch (redisError) {
      this.logger.error(
        `Failed to store refresh token in Redis for user ${user.id}: ${redisError instanceof Error ? redisError.message : redisError}`,
      );
    }

    // DB fallback: always persist hash to Session table
    await this.upsertSessionRefreshHash(user.id, refreshTokenHash);

    return { accessToken, refreshToken };
  }

  /**
   * Change password for a LOCAL-provider user (#116)
   *
   * @throws UnauthorizedException  현재 비밀번호 불일치 또는 OAuth 계정
   * @throws BadRequestException    새 비밀번호 = 현재 비밀번호
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    // Fetch user with passwordHash (excluded from normal queries)
    const user = await this.userRepository.findByIdWithPassword(userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // A password account linked to Google retains its email sign-in and password.
    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'OAuth 계정은 소셜 로그인 제공자에서 비밀번호를 변경해 주세요',
      );
    }

    const isCurrentValid = await this.comparePassword(currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      throw new UnauthorizedException('현재 비밀번호가 올바르지 않습니다');
    }

    // Prevent no-op change
    const isSamePassword = await this.comparePassword(newPassword, user.passwordHash);
    if (isSamePassword) {
      throw new UnauthorizedException('새 비밀번호는 현재 비밀번호와 달라야 합니다');
    }

    const newHash = await this.hashPassword(newPassword);
    await this.userRepository.update(userId, { passwordHash: newHash });

    // Invalidate cached profile so next /me returns fresh data
    await this.cacheService.del(CacheKeys.userProfile(userId));

    this.logger.log(`[auth] password changed: userId=${userId}`);
  }

  /**
   * Hash a password using bcrypt
   * @param password - Plain text password
   * @returns Hashed password
   */
  async hashPassword(password: string): Promise<string> {
    const saltRounds = 12;
    return bcrypt.hash(password, saltRounds);
  }

  /**
   * Compare password with hash
   * @param password - Plain text password
   * @param hash - Hashed password
   * @returns True if match
   */
  async comparePassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  // ---------------------------------------------------------------------------
  // DB Fallback Helpers — Session table persistence for refresh token hash
  // ---------------------------------------------------------------------------

  /**
   * Upsert refresh token hash into Session table (DB fallback).
   * Finds the most recent active session for userId and updates it,
   * or creates a new one if none exists.
   */
  private async upsertSessionRefreshHash(userId: string, hash: string): Promise<void> {
    try {
      const expiresAt = new Date(Date.now() + this.REFRESH_TOKEN_EXPIRY * 1000);
      const now = new Date();

      const existing = await this.sessionRepository.findOne({
        where: { userId, expiresAt: MoreThan(now) },
        order: { createdAt: 'DESC' },
      });

      if (existing) {
        await this.sessionRepository.update(existing.id, {
          refreshTokenHash: hash,
          lastActivityAt: now,
          expiresAt,
        });
      } else {
        await this.sessionRepository.create({
          userId,
          token: crypto.randomBytes(32).toString('hex'),
          refreshTokenHash: hash,
          lastActivityAt: now,
          expiresAt,
        });
      }
    } catch (dbError) {
      // DB 저장 실패는 치명적이지 않음 — Redis가 정상이면 문제없이 동작
      this.logger.error(
        `Failed to upsert session refresh hash for user ${userId}: ${dbError instanceof Error ? dbError.message : dbError}`,
      );
    }
  }

  /**
   * Retrieve refresh token hash from Session table (Redis miss fallback).
   */
  private async getRefreshHashFromDb(userId: string): Promise<string | null> {
    try {
      const session = await this.sessionRepository.findOne({
        where: { userId, expiresAt: MoreThan(new Date()) },
        order: { createdAt: 'DESC' },
      });
      return session?.refreshTokenHash ?? null;
    } catch (dbError) {
      this.logger.error(
        `DB fallback failed for user ${userId}: ${dbError instanceof Error ? dbError.message : dbError}`,
      );
      return null;
    }
  }

  /**
   * Get user by ID (with caching)
   * @param userId - User ID
   * @returns User object or null
   */
  async getUserById(userId: string): Promise<User | null> {
    const cacheKey = CacheKeys.userProfile(userId);
    const ttl = this.cacheService.getTtl('userProfile');

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        return this.userRepository.findById(userId);
      },
      ttl,
    );
  }

  /**
   * Invalidate user cache
   * @param userId - User ID
   */
  async invalidateUserCache(userId: string): Promise<void> {
    await this.cacheService.del(CacheKeys.userProfile(userId));
  }
}
