import { CanActivate, ExecutionContext, Injectable, Logger, HttpStatus, Inject } from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../../common/errors';
import { ConfigService } from '@nestjs/config';
import { RedisConfigService } from '../../../common/config/redis.config';
import { UserAiKeyService } from '../services/user-ai-key.service';
import { PlanCheckService } from '../../subscription/plan-check.service';
import { AI_USER_REPOSITORY, IAiUserRepository } from '../repositories';

/** Redis key TTL: 35 days — covers the full month plus a grace period for the next billing cycle */
const AI_USAGE_TTL_SECONDS = 35 * 24 * 60 * 60;

/**
 * AI monthly usage cap guard (Redis-based request counting).
 *
 * Plan policy:
 *   Free       → 월 N회 허용 (FREE_AI_MONTHLY_CAP env, default 3; 보고서: FREE_REPORT_MONTHLY_CAP, default 1) → 초과 시 429
 *   Pro        → 월 N회 (PRO_AI_MONTHLY_CAP env, default 50) → 초과 시 429
 *   Enterprise → 무제한
 *
 * Redis keys:
 *   General AI:  `ai:usage:{userId}:{YYYY-MM}`
 *   Report only: `ai:report:usage:{userId}:{YYYY-MM}`
 *
 * Redis key: `ai:usage:{userId}:{YYYY-MM}`
 * TTL: 35일 (다음 달 넘어서도 집계 가능하도록)
 *
 * NOTE: This guard increments the counter BEFORE generation.
 * If generation fails, the count is NOT rolled back (intentional — prevents abuse).
 */
@Injectable()
export class AiUsageCapGuard implements CanActivate {
  private readonly logger = new Logger(AiUsageCapGuard.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly redisConfigService: RedisConfigService,
    @Inject(AI_USER_REPOSITORY)
    private readonly userRepository: IAiUserRepository,
    private readonly planCheckService: PlanCheckService,
    private readonly userAiKeyService: UserAiKeyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string | undefined = request.user?.id;

    if (!userId) {
      return true; // Let JwtAuthGuard handle unauthenticated
    }

    const planType = await this.planCheckService.getPlanType(userId);

    this.logger.debug(`AI guard: userId=${userId} planType=${planType}`);

    // --- Admin bypass: ADMIN_AI_BYPASS_EMAILS 환경 변수로 내부 테스터 무제한 허용 ---
    const bypassEmails = this.configService
      .get<string>('ADMIN_AI_BYPASS_EMAILS', '')
      .split(',')
      .map(e => e.trim().toLowerCase())
      .filter(Boolean);

    if (bypassEmails.length > 0) {
      const user = await this.userRepository.findOne({
        where: { id: userId },
        select: { id: true, email: true },
      });
      if (user && bypassEmails.includes(user.email.toLowerCase())) {
        this.logger.debug(`AI bypass: user=${userId} email=${user.email} (admin bypass)`);
        request.aiUsage = { planType: 'enterprise', count: 0, cap: Infinity, redisKey: '' };
        return true;
      }
    }

    // --- BYOK 면제: user_ai_keys에 활성 키가 있으면 캡 체크 스킵 ---
    const hasByokKey = await this.userAiKeyService.hasKey(userId);
    if (hasByokKey) {
      this.logger.debug(`AI BYOK bypass: user=${userId} has own API key`);
      request.aiUsage = { planType: 'byok', count: 0, cap: Infinity, redisKey: '' };
      return true;
    }

    // --- Free: 월 제한 허용 (캔버스 생성 3회, 보고서 1회) ---
    if (planType === 'free') {
      const isReportEndpoint = ((request.route?.path as string) ?? '').includes('/report');
      const freeCap = isReportEndpoint
        ? (this.configService.get<number>('FREE_REPORT_MONTHLY_CAP') ?? 1)
        : (this.configService.get<number>('FREE_AI_MONTHLY_CAP') ?? 3);
      const redisKeyPrefix = isReportEndpoint ? 'ai:report:usage' : 'ai:usage';
      const monthKey = this.getMonthKey();
      const redisKey = `${redisKeyPrefix}:${userId}:${monthKey}`;
      const ttlSeconds = AI_USAGE_TTL_SECONDS;

      const redis = this.redisConfigService.getClient();
      const pipeline = redis.pipeline();
      pipeline.incr(redisKey);
      pipeline.ttl(redisKey);
      const results = await pipeline.exec();

      const newCount = results?.[0]?.[1] as number;
      const currentTtl = results?.[1]?.[1] as number;

      if (currentTtl === -1) {
        await redis.expire(redisKey, ttlSeconds);
      }

      this.logger.debug(
        `AI free usage: user=${userId} type=${isReportEndpoint ? 'report' : 'generate'} count=${newCount}/${freeCap} key=${redisKey}`,
      );

      if (newCount > freeCap) {
        await redis.decr(redisKey);
        this.logger.warn(
          `AI free monthly cap exceeded: user=${userId} count=${newCount - 1}/${freeCap}`,
        );
        throw new BusinessException(
          ErrorCode.AI_MONTHLY_CAP_EXCEEDED,
          isReportEndpoint
            ? `AI 보고서는 Free 플랜에서 월 ${freeCap}회 사용 가능합니다. 업그레이드해주세요.`
            : `AI 생성은 Free 플랜에서 월 ${freeCap}회 사용 가능합니다. 업그레이드해주세요.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      request.aiUsage = { planType: 'free', count: newCount, cap: freeCap, redisKey };
      return true;
    }

    // --- Enterprise: 무제한 ---
    if (planType === 'enterprise') {
      return true;
    }

    // --- Pro / Team: Redis 월별 카운터 체크 ---
    const cap =
      planType === 'team'
        ? (this.configService.get<number>('TEAM_AI_MONTHLY_CAP') ?? 200)
        : (this.configService.get<number>('ai.proMonthlyCap') ?? 50);
    const monthKey = this.getMonthKey();
    const redisKey = `ai:usage:${userId}:${monthKey}`;
    const ttlSeconds = AI_USAGE_TTL_SECONDS;

    const redis = this.redisConfigService.getClient();

    // Atomic INCR + TTL (pipeline)
    const pipeline = redis.pipeline();
    pipeline.incr(redisKey);
    pipeline.ttl(redisKey);
    const results = await pipeline.exec();

    const newCount = results?.[0]?.[1] as number;
    const currentTtl = results?.[1]?.[1] as number;

    // Set TTL on first use
    if (currentTtl === -1) {
      await redis.expire(redisKey, ttlSeconds);
    }

    this.logger.debug(
      `AI usage: user=${userId} plan=${planType} count=${newCount}/${cap} key=${redisKey}`,
    );

    if (newCount > cap) {
      // Rollback the increment (we don't want to count rejected requests)
      await redis.decr(redisKey);

      const _resetDate = this.getResetDate();

      this.logger.warn(`AI monthly cap exceeded: user=${userId} count=${newCount - 1}/${cap}`);

      throw new BusinessException(
        ErrorCode.AI_MONTHLY_CAP_EXCEEDED,
        '월 AI 사용량 초과. Pro 크레딧 추가 구매 필요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Attach usage info to request for downstream use
    request.aiUsage = {
      planType,
      count: newCount,
      cap,
      redisKey,
    };

    return true;
  }

  /**
   * Returns current month key in YYYY-MM format (UTC).
   */
  private getMonthKey(): string {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  /**
   * Returns the first day of the next month (UTC) as reset date string.
   */
  private getResetDate(): string {
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return nextMonth.toISOString().split('T')[0] ?? nextMonth.toISOString();
  }
}
