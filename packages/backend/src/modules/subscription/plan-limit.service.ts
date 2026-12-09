import { Injectable, Inject, Logger } from '@nestjs/common';
import { Subscription } from '../../entities';
import type { PlanFeatures } from '../../entities/subscription-plan.entity';
import { SUBSCRIPTION_REPOSITORY, ISubscriptionRepository } from './repositories';

/**
 * Default features for users without an active subscription (Free fallback)
 */
const FREE_DEFAULTS: PlanFeatures = {
  monthlyCredits: 100,
  maxTeamMembers: 1,
  maxWorkspaces: 1,
  maxCanvasesPerWorkspace: 3,
  maxStorageMb: 100,
  aiPriority: 1,
  realtimeCollaboration: false,
  versionHistory: false,
  historyRetentionDays: 0,
  exportEnabled: true,
  apiAccess: false,
  customBranding: false,
  prioritySupport: false,
  ssoEnabled: false,
};

/**
 * PlanLimitService
 *
 * Shared service for looking up a user's active subscription plan features.
 * Used by CanvasService, WorkspaceService, TeamService, FileService to
 * enforce resource limits (#125).
 */
@Injectable()
export class PlanLimitService {
  private readonly logger = new Logger(PlanLimitService.name);

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ISubscriptionRepository,
  ) {}

  /**
   * Get the active plan features for a user.
   * Returns Free defaults if no active subscription found.
   * -1 means unlimited.
   */
  async getFeatures(userId: string): Promise<PlanFeatures> {
    const sub = await this.subscriptionRepository.findActiveWithPlan(userId);

    if (!sub?.plan?.features) {
      return FREE_DEFAULTS;
    }

    return sub.plan.features;
  }
}
