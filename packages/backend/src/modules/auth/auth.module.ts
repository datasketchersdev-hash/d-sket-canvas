import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthController } from './auth.controller';
import { UserSettingsController } from './user-settings.controller';
import { AuthService } from './auth.service';
import { GoogleOAuthStateService } from './google-oauth-state.service';
import { googleOAuthConfigured } from './google-redirect.utils';
import { User } from '../../entities/user.entity';
import { Session } from '../../entities/session.entity';

// Strategies
import { JwtStrategy, JwtRefreshStrategy, LocalStrategy, GoogleStrategy } from './strategies'; // GitHubStrategy removed: CEO decision

// Repository abstraction (P0 Step 2)
import {
  TypeOrmAuthUserRepository,
  TypeOrmSessionRepository,
  AUTH_USER_REPOSITORY,
  SESSION_REPOSITORY,
} from './repositories';

/**
 * Authentication Module
 *
 * This module handles all authentication-related functionality including:
 * - User registration and login (email/password)
 * - JWT token generation and validation
 * - Refresh token management with Redis storage
 * - OAuth integrations (Google only; GitHub disabled)
 * - Token blacklisting for secure logout
 *
 * @remarks
 * Security features:
 * - Access tokens expire in 15 minutes
 * - Refresh tokens expire in 7 days
 * - Refresh tokens are hashed and stored in Redis
 * - Tokens can be blacklisted on logout
 * - Passwords are hashed using bcrypt with 12 salt rounds
 */
@Module({
  imports: [
    ConfigModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn: configService.get<string>('jwt.expiresIn', '1h'),
        },
      }),
    }),
    TypeOrmModule.forFeature([User, Session]),
  ],
  controllers: [AuthController, UserSettingsController],
  providers: [
    AuthService,
    GoogleOAuthStateService,
    // Passport Strategies
    JwtStrategy,
    JwtRefreshStrategy,
    LocalStrategy,
    {
      provide: GoogleStrategy,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => googleOAuthConfigured(config) ? new GoogleStrategy(config) : null,
    },
    // GitHubStrategy, // CEO decision: GitHub OAuth disabled
    // Repository providers (P0 Step 2)
    {
      provide: AUTH_USER_REPOSITORY,
      useClass: TypeOrmAuthUserRepository,
    },
    {
      provide: SESSION_REPOSITORY,
      useClass: TypeOrmSessionRepository,
    },
  ],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
