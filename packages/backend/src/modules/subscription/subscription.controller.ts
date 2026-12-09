import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  UseGuards,
  HttpStatus,
  HttpCode,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { SubscriptionService } from './subscription.service';
import { getPublicBetaAccess } from '../beta/beta-access-policy';
import { arePaymentsEnabled } from '../payment/payment-availability';
import {
  SubscriptionDto,
  PlansListDto,
  CreateSubscriptionDto,
  ChangePlanDto,
  CancelSubscriptionDto,
  UpdateSubscriptionDto,
  SubscriptionWithUsageDto,
  StartTrialDto,
  TrialStatusDto,
} from './dto';

/**
 * SubscriptionController handles subscription management endpoints
 */
@ApiTags('Subscriptions')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionController {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Get all available subscription plans (public - no auth required)
   */
  @Get('plans')
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @Public()
  @Header('Cache-Control', 'no-cache')
  @ApiOperation({
    summary: 'Get available plans',
    description: 'Get all available subscription plans',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Plans retrieved successfully',
    type: PlansListDto,
  })
  async getPlans(): Promise<PlansListDto> {
    const plans = await this.subscriptionService.getPlans();
    return {
      plans,
      paymentsEnabled: arePaymentsEnabled(this.config),
      betaAccess: getPublicBetaAccess(this.config),
    };
  }

  /**
   * Get current user's subscription
   */
  @Get('current')
  @ApiOperation({
    summary: 'Get current subscription',
    description: "Get the current user's active subscription",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subscription retrieved successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No active subscription found',
  })
  async getCurrentSubscription(@CurrentUser() user: User): Promise<SubscriptionDto | null> {
    return this.subscriptionService.getCurrentSubscription(user.id);
  }

  /**
   * Get current subscription with usage statistics
   */
  @Get('current/usage')
  @ApiOperation({
    summary: 'Get subscription with usage',
    description: 'Get the current subscription with credit usage statistics',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subscription with usage retrieved successfully',
    type: SubscriptionWithUsageDto,
  })
  async getSubscriptionWithUsage(
    @CurrentUser() user: User,
  ): Promise<SubscriptionWithUsageDto | null> {
    return this.subscriptionService.getSubscriptionWithUsage(user.id);
  }

  /**
   * Create a new subscription (subscribe to a plan)
   */
  @Post()
  @ApiOperation({
    summary: 'Create subscription',
    description: 'Subscribe to a plan',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Subscription created successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'User already has an active subscription',
  })
  async createSubscription(
    @CurrentUser() user: User,
    @Body() dto: CreateSubscriptionDto,
  ): Promise<SubscriptionDto> {
    return this.subscriptionService.createSubscription(user.id, dto);
  }

  /**
   * Change subscription plan
   */
  @Post('change-plan')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change plan',
    description: 'Upgrade or downgrade subscription plan',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Plan changed successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No active subscription found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Already on this plan',
  })
  async changePlan(
    @CurrentUser() user: User,
    @Body() dto: ChangePlanDto,
  ): Promise<SubscriptionDto> {
    return this.subscriptionService.changePlan(user.id, dto);
  }

  /**
   * Cancel subscription
   */
  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel subscription',
    description: 'Cancel the current subscription',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subscription cancelled successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No active subscription found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot cancel free plan',
  })
  async cancelSubscription(
    @CurrentUser() user: User,
    @Body() dto: CancelSubscriptionDto,
  ): Promise<SubscriptionDto> {
    return this.subscriptionService.cancelSubscription(user.id, dto);
  }

  /**
   * Reactivate a cancelled subscription
   */
  @Post('reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reactivate subscription',
    description: 'Reactivate a cancelled subscription before it expires',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subscription reactivated successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No cancelled subscription found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Subscription has already expired',
  })
  async reactivateSubscription(@CurrentUser() user: User): Promise<SubscriptionDto> {
    return this.subscriptionService.reactivateSubscription(user.id);
  }

  /**
   * Update subscription settings
   */
  @Patch()
  @ApiOperation({
    summary: 'Update subscription',
    description: 'Update subscription settings like auto-renewal',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Subscription updated successfully',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No active subscription found',
  })
  async updateSubscription(
    @CurrentUser() user: User,
    @Body() dto: UpdateSubscriptionDto,
  ): Promise<SubscriptionDto> {
    return this.subscriptionService.updateSubscription(user.id, dto);
  }

  /**
   * Check trial eligibility for the current user.
   *
   * FE 사용 패턴:
   *   - 결제 페이지 진입 시 호출 → canStartTrial: true이면 "무료 체험 시작" 버튼 노출
   *   - reason: 'trial_active' 이면 daysRemaining / trialEnd로 남은 기간 표시
   *   - reason: 'trial_used'   이면 체험 종료 안내 UI 노출
   *   - reason: 'already_subscribed' 이면 Trial CTA 숨김
   */
  @Get('trial')
  @ApiOperation({
    summary: 'Get Pro trial status',
    description:
      'Check whether the current user is eligible to start a free Pro trial. ' +
      'Call this on the billing/upgrade page to decide whether to show the "Start Free Trial" CTA.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Trial eligibility status',
    type: TrialStatusDto,
    schema: {
      examples: {
        eligible: {
          summary: '체험 가능',
          value: { canStartTrial: true, trialDays: 14 },
        },
        active: {
          summary: '체험 진행 중',
          value: {
            canStartTrial: false,
            reason: 'trial_active',
            trialEnd: '2026-04-12T00:00:00.000Z',
            daysRemaining: 14,
          },
        },
        used: {
          summary: '이미 체험 사용',
          value: { canStartTrial: false, reason: 'trial_used' },
        },
        subscribed: {
          summary: '유료 구독 중',
          value: { canStartTrial: false, reason: 'already_subscribed' },
        },
      },
    },
  })
  async getTrialStatus(@CurrentUser() user: User): Promise<TrialStatusDto> {
    return this.subscriptionService.getTrialStatus(user.id);
  }

  /**
   * Start a free Pro trial.
   *
   * 성공 응답의 SubscriptionDto에서 FE가 확인할 핵심 필드:
   *   - status: 'TRIALING'
   *   - trialEnd: ISO 날짜 문자열 (체험 만료일)
   *   - plan.type: 'PRO'
   *   - autoRenew: false (체험은 자동 갱신 없음)
   *
   * 409 발생 케이스: 이미 유료 구독 중이거나 체험을 이미 사용한 경우.
   * FE에서는 POST 전 GET /trial로 canStartTrial 확인 권장.
   */
  @Post('trial')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Start free Pro trial',
    description:
      'Activate a one-time free Pro trial (7 or 14 days). ' +
      'Each user account is limited to one lifetime trial. ' +
      'On success, the user is immediately credited with Pro-tier monthly credits. ' +
      'Trial does NOT auto-renew — the subscription expires at trialEnd.',
  })
  @ApiBody({
    type: StartTrialDto,
    description: '`trialDays` 생략 시 기본값 14일. 허용값: 7 | 14',
    examples: {
      default: { summary: '14일 체험 (기본)', value: {} },
      sevenDay: { summary: '7일 체험', value: { trialDays: 7 } },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: '체험 구독 생성 성공. status="TRIALING", trialEnd=만료일, autoRenew=false.',
    type: SubscriptionDto,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      '체험 불가 — 이미 유료 구독 중(reason: already_subscribed), ' +
      '체험 진행 중(reason: trial_active), 또는 체험 사용 완료(reason: trial_used).',
    schema: {
      example: { statusCode: 409, message: 'Trial already used', error: 'Conflict' },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'trialDays 값이 7 또는 14가 아닌 경우',
  })
  async startTrial(
    @CurrentUser() user: User,
    @Body() dto: StartTrialDto,
  ): Promise<SubscriptionDto> {
    return this.subscriptionService.startTrial(user.id, dto);
  }
}
