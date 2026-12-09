import {
  Controller,
  Post,
  Patch,
  Body,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
  Header,
  Query,
  ForbiddenException,
  BadRequestException,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { AuthService } from './auth.service';
import { extractAccessToken } from './strategies/jwt.strategy';
import { emailLoginEnabled, emailSignupEnabled, googleOAuthConfigured, googleOAuthRedirect, googleTermsVersion } from './google-redirect.utils';
import { GoogleOAuthStateService } from './google-oauth-state.service';
import { CompleteGoogleAuthDto, CompleteGoogleAuthSchema } from './dto/complete-google-auth.dto';
import type { VerifiedGoogleIdentity } from './strategies/google.strategy';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  RefreshTokenDto,
  LogoutDto,
  TokensDto,
  ChangePasswordDto,
} from './dto';
import {
  JwtAuthGuard,
  JwtRefreshAuthGuard,
  LocalAuthGuard,
  GoogleAuthGuard,
  // GitHubAuthGuard, // CEO decision: GitHub OAuth disabled
} from './guards';
import { Public, CurrentUser } from './decorators';
import { AuthProvider, User } from '../../entities/user.entity';
import { ConfigService } from '@nestjs/config';
import { isUser, isUserWithRefreshToken } from '../../common/guards/type-guards';
import { Throttle } from '@nestjs/throttler';
import { ZodValidationPipe } from '../../common/validation';

/**
 * User info response DTO for Swagger documentation
 */
class UserInfoDto {
  id: string;
  email: string;
  name: string;
  avatar?: string | null;
  provider: string;
  emailVerified: boolean;
  credits: number;
  createdAt: Date;
}

/**
 * Authentication Controller
 *
 * Handles all authentication-related HTTP endpoints including:
 * - Local authentication (email/password)
 * - JWT token management (access/refresh)
 * - OAuth authentication (Google, GitHub)
 */
@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly oauthState: GoogleOAuthStateService,
  ) {}

  @Public()
  @Get('capabilities')
  @Header('Cache-Control', 'no-store')
  getCapabilities(): { googleEnabled: boolean; emailLoginEnabled: boolean; emailSignupEnabled: boolean } {
    return {
      googleEnabled: googleOAuthConfigured(this.configService),
      emailLoginEnabled: emailLoginEnabled(this.configService),
      emailSignupEnabled: emailSignupEnabled(this.configService),
    };
  }

  /**
   * Register a new user
   */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60 } }) // 10 req/min — brute-force protection
  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({
    status: 201,
    description: 'User registered successfully',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 409, description: 'User with this email already exists' })
  async register(@Body() registerDto: RegisterDto, @Req() req: Request): Promise<AuthResponseDto> {
    if (!emailSignupEnabled(this.configService)) {
      throw new ForbiddenException({ code: 'EMAIL_SIGNUP_DISABLED', message: 'New accounts must sign up with Google.' });
    }
    const acceptLanguage = req.headers['accept-language'];
    return this.authService.register(registerDto, acceptLanguage);
  }

  /**
   * Login with email and password
   */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60 } }) // 10 req/min — brute-force protection
  @UseGuards(LocalAuthGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Login successful',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  @ApiResponse({ status: 403, description: 'Email login is disabled' })
  async login(@Req() req: Request): Promise<AuthResponseDto> {
    // User is attached to request by LocalAuthGuard
    if (!isUser(req.user)) {
      throw new UnauthorizedException('User not authenticated');
    }
    return this.authService.login(req.user);
  }

  /**
   * Refresh access token using refresh token
   */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60 } }) // 10 req/min — token refresh protection
  @UseGuards(JwtRefreshAuthGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiBody({ type: RefreshTokenDto })
  @ApiResponse({
    status: 200,
    description: 'Token refreshed successfully',
    type: TokensDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  async refreshTokens(@Req() req: Request): Promise<TokensDto> {
    if (!isUserWithRefreshToken(req.user)) {
      throw new UnauthorizedException('Invalid user session');
    }
    return this.authService.refreshTokens(req.user.id, req.user.refreshToken);
  }

  /**
   * Logout user and invalidate tokens
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Logout user' })
  @ApiBody({ type: LogoutDto, required: false })
  @ApiResponse({ status: 200, description: 'Logout successful' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async logout(
    @CurrentUser() user: User,
    @Body() body: LogoutDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req: Request,
  ): Promise<{ message: string }> {
    const accessToken = extractAccessToken(req);
    if (!accessToken) throw new UnauthorizedException('Access token required');
    await this.authService.logout(user.id, accessToken, body?.refreshToken ?? req.cookies?.refresh_token ?? req.cookies?.refreshToken);

    // Clear cookies — both camelCase (login) and snake_case (OAuth) variants
    res.clearCookie('accessToken', { path: '/' });
    res.clearCookie('refreshToken', { path: '/' });
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });

    return { message: 'Logout successful' };
  }

  /**
   * Get current authenticated user profile
   */
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({
    status: 200,
    description: 'Current user profile',
    type: UserInfoDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getCurrentUser(@CurrentUser() user: User): Promise<UserInfoDto> {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      provider: user.provider,
      emailVerified: user.emailVerified,
      credits: user.credits,
      createdAt: user.createdAt,
    };
  }

  /**
   * Change password for local-auth users (#116)
   */
  @UseGuards(JwtAuthGuard)
  @Patch('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('JWT-auth')
  @Throttle({ auth: { limit: 5, ttl: 60 } }) // 5 req/min — brute-force protection
  @ApiOperation({
    summary: '비밀번호 변경',
    description:
      '현재 비밀번호를 확인한 뒤 새 비밀번호로 변경합니다.\n\n' +
      '**제약**: 이메일/비밀번호(LOCAL) 계정 전용. OAuth 계정은 각 제공자에서 변경해 주세요.',
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({ status: 204, description: '비밀번호 변경 성공' })
  @ApiResponse({ status: 401, description: '현재 비밀번호 불일치 또는 OAuth 계정' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.authService.changePassword(userId, dto.currentPassword, dto.newPassword);
  }

  /**
   * Get tokens from httpOnly cookies (for OAuth callback)
   */
  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60 } }) // #959: 10 req/min — prevent brute-force token extraction
  @Get('tokens')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get tokens from cookies' })
  @ApiResponse({
    status: 200,
    description: 'Tokens retrieved from cookies',
    type: TokensDto,
  })
  @ApiResponse({ status: 401, description: 'No tokens found in cookies' })
  async getTokensFromCookies(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TokensDto> {
    // #959: Read from httpOnly cookies (keys match googleAuthCallback)
    const accessToken = req.cookies?.access_token ?? req.cookies?.accessToken;
    const refreshToken = req.cookies?.refresh_token ?? req.cookies?.refreshToken;

    if (!accessToken || !refreshToken) {
      throw new UnauthorizedException('No tokens found in cookies');
    }

    // Clear httpOnly cookies after extraction — single-use
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });

    return { accessToken, refreshToken };
  }

  // =========================================================================
  // Google OAuth Authentication
  // =========================================================================

  /**
   * Initiate Google OAuth2 authentication
   */
  @Public()
  @UseGuards(GoogleAuthGuard)
  @Get('google')
  @ApiOperation({ summary: 'Initiate Google OAuth2 authentication' })
  @ApiResponse({ status: 302, description: 'Redirects to Google login page' })
  async googleAuth(): Promise<void> {
    // Guard initiates the OAuth flow
  }

  /**
   * Handle Google OAuth2 callback
   */
  @Public()
  @UseGuards(GoogleAuthGuard)
  @Get('google/callback')
  @ApiOperation({ summary: 'Google OAuth2 callback' })
  @ApiResponse({
    status: 302,
    description: 'Redirects to frontend with tokens in httpOnly cookies',
  })
  async googleAuthCallback(@Req() req: Request, @Res() res: Response): Promise<void> {
    const profile = (req.user as VerifiedGoogleIdentity | undefined)?.googleIdentity;
    if (!profile) {
      throw new UnauthorizedException('User not authenticated');
    }
    const frontendUrl = this.configService.get<string>('frontendUrl', 'http://localhost:3000');
    try {
      const step = await this.authService.getGoogleAccountStep(profile);
      if (step !== 'login') {
        const attempt = await this.oauthState.stage(req, profile, step);
        res.redirect(googleOAuthRedirect(frontendUrl, false, attempt));
        return;
      }
      const { user } = await this.authService.authenticateOAuthUser(profile, AuthProvider.GOOGLE);
      this.setGoogleAuthCookies(res, await this.authService.generateTokens(user));
      res.redirect(googleOAuthRedirect(frontendUrl, true));
    } catch {
      res.redirect(googleOAuthRedirect(frontendUrl, false));
    }
  }

  @Public()
  @Get('google/pending')
  @Header('Cache-Control', 'no-store')
  async getPendingGoogleAuth(@Req() req: Request, @Query('attempt') attempt: string) {
    const pending = await this.oauthState.readPending(req, attempt);
    return { mode: pending.mode, termsVersion: googleTermsVersion(this.configService) };
  }

  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60 } })
  @Post('google/complete')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async completeGoogleAuth(
    @Req() req: Request,
    @Body(new ZodValidationPipe(CompleteGoogleAuthSchema)) body: CompleteGoogleAuthDto,
  ) {
    const pending = await this.oauthState.readPending(req, body.attempt);
    let completion: { authenticatedLocalUserId: string } | { termsVersion: string };
    if (pending.mode === 'link') {
      if (!body.password) throw new BadRequestException('Enter your existing password to link Google');
      const user = await this.authService.validateUser(pending.profile.email, body.password);
      if (!user) throw new UnauthorizedException('Existing account password is incorrect');
      completion = { authenticatedLocalUserId: user.id };
    } else {
      const termsVersion = googleTermsVersion(this.configService);
      if (body.termsVersion !== termsVersion) throw new BadRequestException('Accept the current Canvas terms');
      completion = { termsVersion };
    }

    await this.oauthState.consumePending(pending.attempt, pending.raw);
    const { user, createdAccount } = await this.authService.authenticateOAuthUser(pending.profile, AuthProvider.GOOGLE, completion);
    return { ...await this.authService.login(user), createdAccount };
  }

  private setGoogleAuthCookies(res: Response, tokens: TokensDto): void {

    // #959: Set tokens in httpOnly cookies — FE reads via GET /auth/tokens
    const isProduction = this.configService.get<string>('NODE_ENV') === 'production';
    const cookieOptions = {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax' as const,
      path: '/',
    };

    // Access token expires in 15 minutes
    res.cookie('access_token', tokens.accessToken, {
      ...cookieOptions,
      maxAge: 15 * 60 * 1000,
    });

    // Refresh token expires in 7 days
    res.cookie('refresh_token', tokens.refreshToken, {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  // =========================================================================
  // GitHub OAuth — Disabled (CEO decision)
  // =========================================================================

  /*
  @Public()
  @UseGuards(GitHubAuthGuard)
  @Get('github')
  async githubAuth(): Promise<void> {}

  @Public()
  @UseGuards(GitHubAuthGuard)
  @Get('github/callback')
  async githubAuthCallback(@Req() req: Request, @Res() res: Response): Promise<void> {}
  */
}
