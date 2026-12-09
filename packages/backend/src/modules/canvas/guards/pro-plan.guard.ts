import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../../common/errors';
import { PlanCheckService } from '../../subscription/plan-check.service';

/**
 * Pro Plan Guard
 *
 * Phase 3-B: save-as-template 등 Pro 전용 기능 보호.
 *
 * - Free → 403 ForbiddenException
 * - Pro / Enterprise → 통과
 *
 * Plan resolution delegated to PlanCheckService (shared with AiUsageCapGuard).
 */
@Injectable()
export class ProPlanGuard implements CanActivate {
  private readonly logger = new Logger(ProPlanGuard.name);

  constructor(private readonly planCheckService: PlanCheckService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string | undefined = request.user?.id;

    if (!userId) {
      return true; // JwtAuthGuard가 먼저 처리
    }

    const planType = await this.planCheckService.getPlanType(userId);

    this.logger.debug(`ProPlanGuard: userId=${userId} planType=${planType}`);

    if (planType === 'free') {
      throw new BusinessException(ErrorCode.PRO_PLAN_REQUIRED, 'Pro plan required', 403);
    }

    return true;
  }
}
