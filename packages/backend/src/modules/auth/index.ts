/**
 * Authentication Module - Public API
 *
 * This module exports all authentication-related components
 * for use in other parts of the application.
 */

// Module
export { AuthModule } from './auth.module';

// Service
export { AuthService, OAuthUserProfile } from './auth.service';

// Controller
export { AuthController } from './auth.controller';

// DTOs
export { LoginDto, RegisterDto, TokensDto, AuthResponseDto, RefreshTokenDto } from './dto';

// Strategies
export {
  JwtStrategy,
  JwtPayload,
  JwtRefreshStrategy,
  JwtRefreshPayload,
  LocalStrategy,
  GoogleStrategy,
  GitHubStrategy,
} from './strategies';

// Guards
export {
  JwtAuthGuard,
  JwtRefreshAuthGuard,
  LocalAuthGuard,
  GoogleAuthGuard,
  GitHubAuthGuard,
} from './guards';

// Decorators
export { Public, IS_PUBLIC_KEY, CurrentUser } from './decorators';
