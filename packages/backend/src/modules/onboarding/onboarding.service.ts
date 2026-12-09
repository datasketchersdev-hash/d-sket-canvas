import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Canvas, CanvasStatus } from '../../entities/canvas.entity';
import { WorkspaceService } from '../workspace/workspace.service';
import {
  OnboardingStatusDto,
  CompleteStepDto,
  OnboardingTemplateDto,
  OnboardingWelcomeCanvasDto,
} from './dto';
import {
  ONBOARDING_USER_REPOSITORY,
  ONBOARDING_CANVAS_REPOSITORY,
  ONBOARDING_CANVAS_TEMPLATE_REPOSITORY,
  IOnboardingUserRepository,
  IOnboardingCanvasRepository,
  IOnboardingCanvasTemplateRepository,
} from './repositories';

/** All three steps must be complete to auto-complete onboarding */
const REQUIRED_STEPS: Array<keyof OnboardingStatusDto['steps']> = [
  'workspaceCreated',
  'firstCanvasCreated',
  'tutorialCompleted',
];

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    @Inject(ONBOARDING_USER_REPOSITORY)
    private readonly userRepository: IOnboardingUserRepository,
    @Inject(ONBOARDING_CANVAS_REPOSITORY)
    private readonly canvasRepository: IOnboardingCanvasRepository,
    @Inject(ONBOARDING_CANVAS_TEMPLATE_REPOSITORY)
    private readonly templateRepository: IOnboardingCanvasTemplateRepository,
    private readonly workspaceService: WorkspaceService,
  ) {}

  // ── Event listener ──────────────────────────────────────────────────────────

  /**
   * Auto-setup when a new user registers:
   * 1. Create (or ensure) default workspace
   * 2. Create a blank "Welcome Canvas"
   * 3. Mark workspaceCreated + firstCanvasCreated in preferences
   *
   * Errors are logged and swallowed — must not break registration.
   */
  @OnEvent('user.registered')
  async onUserRegistered(payload: { userId: string }): Promise<void> {
    try {
      const workspace = await this.workspaceService.getOrCreateDefaultWorkspace(payload.userId);

      const canvas = this.canvasRepository.build({
        name: 'Welcome Canvas',
        description: 'D-Sket에 오신 것을 환영합니다! 이 캔버스에서 아이디어를 시각화해 보세요.',
        ownerId: payload.userId,
        folderId: null,
        status: CanvasStatus.ACTIVE,
        nodes: [],
        edges: [],
        version: 1,
      });
      const savedCanvas = await this.canvasRepository.save(canvas);

      await this.setSteps(payload.userId, {
        workspaceCreated: true,
        firstCanvasCreated: true,
      });

      this.logger.log(
        `Onboarding initialized: user=${payload.userId} workspace=${workspace.id} canvas=${savedCanvas.id}`,
      );
    } catch (err) {
      this.logger.error(
        `Onboarding setup failed for user ${payload.userId}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  /** GET /onboarding/status */
  async getStatus(userId: string): Promise<OnboardingStatusDto> {
    const user = await this.findUser(userId);
    const ob = user.preferences?.onboarding ?? {};

    return {
      hasCompletedOnboarding: user.hasCompletedOnboarding,
      completedAt: ob.completedAt,
      steps: {
        workspaceCreated: ob.workspaceCreated ?? false,
        firstCanvasCreated: ob.firstCanvasCreated ?? false,
        tutorialCompleted: ob.tutorialCompleted ?? false,
      },
    };
  }

  /** PATCH /onboarding/steps — mark one step complete, auto-complete if all done */
  async completeStep(userId: string, dto: CompleteStepDto): Promise<OnboardingStatusDto> {
    await this.setSteps(userId, { [dto.step]: true });
    const status = await this.getStatus(userId);

    if (!status.hasCompletedOnboarding && REQUIRED_STEPS.every(s => status.steps[s])) {
      try {
        await this.markCompleted(userId);
        status.hasCompletedOnboarding = true;
        status.completedAt = new Date().toISOString();
      } catch (err) {
        // 완료 마킹 실패는 치명적이지 않음 — 부분 완료 상태 유지, 다음 요청에서 재시도
        this.logger.error(
          `markCompleted failed for user ${userId}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    return status;
  }

  /** POST /onboarding/complete — force-complete regardless of step state */
  async completeOnboarding(userId: string): Promise<void> {
    await this.findUser(userId); // ensure exists
    await this.markCompleted(userId);
  }

  /** GET /onboarding/recommended-templates */
  async getRecommendedTemplates(): Promise<OnboardingTemplateDto[]> {
    const templates = await this.templateRepository.findRecommended(8);

    return templates.map(t => ({
      id: t.id,
      name: t.name,
      description: t.description ?? undefined,
      category: t.category,
      thumbnailUrl: t.thumbnailUrl ?? undefined,
      isOfficial: t.isOfficial,
      usageCount: t.usageCount,
      tags: t.tags ?? undefined,
    }));
  }

  /** POST /onboarding/welcome-canvas — idempotent re-creation if lost */
  async ensureWelcomeCanvas(userId: string): Promise<OnboardingWelcomeCanvasDto> {
    const workspace = await this.workspaceService.getOrCreateDefaultWorkspace(userId);

    const existing = await this.canvasRepository.findOne({
      where: { ownerId: userId, name: 'Welcome Canvas', status: CanvasStatus.ACTIVE },
    });

    if (existing) {
      return { canvasId: existing.id, workspaceId: workspace.id };
    }

    const canvas = await this.canvasRepository.save(
      this.canvasRepository.build({
        name: 'Welcome Canvas',
        description: 'D-Sket에 오신 것을 환영합니다! 이 캔버스에서 아이디어를 시각화해 보세요.',
        ownerId: userId,
        folderId: null,
        status: CanvasStatus.ACTIVE,
        nodes: [],
        edges: [],
        version: 1,
      }),
    );

    await this.setSteps(userId, { workspaceCreated: true, firstCanvasCreated: true });
    return { canvasId: canvas.id, workspaceId: workspace.id };
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  private async findUser(userId: string) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User not found: ${userId}`);
    return user;
  }

  /**
   * Deep-merge partial step updates into preferences.onboarding JSONB.
   * Uses jsonb_build_object to merge only the onboarding sub-object, preserving
   * all other preference keys and existing onboarding steps.
   */
  private async setSteps(userId: string, steps: Partial<Record<string, boolean>>): Promise<void> {
    // Parameterized to prevent injection: steps values are booleans (safe)
    try {
      await this.userRepository.query(
        `UPDATE users
         SET preferences = preferences || jsonb_build_object(
           'onboarding',
           COALESCE(preferences->'onboarding', '{}'::jsonb) || $1::jsonb
         )
         WHERE id = $2`,
        [JSON.stringify(steps), userId],
      );
    } catch (err) {
      this.logger.error(
        `setSteps DB query failed for user ${userId}: ${err instanceof Error ? err.message : err}`,
      );
      // 스텝 저장 실패는 온보딩 흐름을 차단하지 않음 (이벤트 격리)
    }
  }

  private async markCompleted(userId: string): Promise<void> {
    const completedAt = new Date().toISOString();
    await this.userRepository.query(
      `UPDATE users
       SET "hasCompletedOnboarding" = true,
           preferences = preferences || jsonb_build_object(
             'onboarding',
             COALESCE(preferences->'onboarding', '{}'::jsonb) || $1::jsonb
           )
       WHERE id = $2`,
      [JSON.stringify({ completedAt }), userId],
    );
  }
}
