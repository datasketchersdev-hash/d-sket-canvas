import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { OnboardingService } from './onboarding.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  OnboardingStatusDto,
  CompleteStepDto,
  OnboardingTemplateDto,
  OnboardingWelcomeCanvasDto,
} from './dto';

/**
 * Onboarding Controller (#109)
 *
 * API endpoints for first-user experience:
 * - GET  /onboarding/status                → 온보딩 진행 상태 조회
 * - PATCH /onboarding/steps               → 개별 단계 완료 처리
 * - POST /onboarding/complete             → 온보딩 전체 완료 처리
 * - GET  /onboarding/recommended-templates → 신규 사용자 추천 템플릿
 * - POST /onboarding/welcome-canvas       → 웰컴 캔버스 생성(멱등)
 *
 * FE Usage:
 * - 최초 로그인 후 hasCompletedOnboarding === false 이면 온보딩 플로우 진입
 * - 각 단계 완료 시 PATCH /steps 호출 → 모든 단계 완료 시 자동으로 hasCompletedOnboarding = true
 * - 스킵 버튼은 POST /complete 호출
 */
@ApiTags('Onboarding')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('status')
  @ApiOperation({
    summary: '온보딩 상태 조회',
    description:
      '현재 사용자의 온보딩 완료 여부 및 각 단계 상태를 반환합니다.\n\n' +
      '**FE**: 로그인 직후 호출. `hasCompletedOnboarding === false`이면 온보딩 플로우를 표시합니다.',
  })
  @ApiResponse({ status: 200, type: OnboardingStatusDto })
  getStatus(@CurrentUser('id') userId: string): Promise<OnboardingStatusDto> {
    return this.onboardingService.getStatus(userId);
  }

  @Patch('steps')
  @ApiOperation({
    summary: '온보딩 단계 완료',
    description:
      '특정 온보딩 단계를 완료 처리합니다. 모든 단계 완료 시 `hasCompletedOnboarding`이 자동으로 `true`로 설정됩니다.\n\n' +
      '**단계 목록**: `workspaceCreated` | `firstCanvasCreated` | `tutorialCompleted`',
  })
  @ApiResponse({ status: 200, type: OnboardingStatusDto })
  completeStep(
    @CurrentUser('id') userId: string,
    @Body() dto: CompleteStepDto,
  ): Promise<OnboardingStatusDto> {
    return this.onboardingService.completeStep(userId, dto);
  }

  @Post('complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: '온보딩 완료 (스킵 포함)',
    description:
      '단계 완료와 무관하게 온보딩을 즉시 완료 처리합니다. 사용자가 "건너뛰기"를 선택한 경우에 호출하세요.',
  })
  @ApiResponse({ status: 204 })
  completeOnboarding(@CurrentUser('id') userId: string): Promise<void> {
    return this.onboardingService.completeOnboarding(userId);
  }

  @Get('recommended-templates')
  @ApiOperation({
    summary: '신규 사용자 추천 템플릿',
    description:
      '온보딩 화면에 표시할 추천 템플릿 목록을 반환합니다 (최대 8개).\n\n' +
      'Official 템플릿 우선, 이후 사용량 순으로 정렬됩니다.',
  })
  @ApiResponse({ status: 200, type: [OnboardingTemplateDto] })
  getRecommendedTemplates(): Promise<OnboardingTemplateDto[]> {
    return this.onboardingService.getRecommendedTemplates();
  }

  @Post('welcome-canvas')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '웰컴 캔버스 생성 (멱등)',
    description:
      '가입 시 자동 생성된 웰컴 캔버스 정보를 반환하거나, 없으면 새로 생성합니다.\n\n' +
      '**멱등 보장**: 이미 존재하면 재생성하지 않고 기존 캔버스 ID를 반환합니다.',
  })
  @ApiResponse({ status: 200, type: OnboardingWelcomeCanvasDto })
  ensureWelcomeCanvas(@CurrentUser('id') userId: string): Promise<OnboardingWelcomeCanvasDto> {
    return this.onboardingService.ensureWelcomeCanvas(userId);
  }
}
