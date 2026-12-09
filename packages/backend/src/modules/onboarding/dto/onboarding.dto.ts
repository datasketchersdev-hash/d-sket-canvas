import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CompleteStepSchema = z.object({
  step: z.enum(['workspaceCreated', 'firstCanvasCreated', 'tutorialCompleted']),
});

// ─── Input DTOs (createZodDto) ────────────────────────────────────────────────

export class CompleteStepDto extends createZodDto(CompleteStepSchema) {}

// ─── Response / shape DTOs (no class-validator, kept as plain classes) ────────

export class OnboardingStepsDto {
  workspaceCreated: boolean;
  firstCanvasCreated: boolean;
  tutorialCompleted: boolean;
}

export class OnboardingStatusDto {
  hasCompletedOnboarding: boolean;
  steps: OnboardingStepsDto;
  completedAt?: string | undefined;
}

export class OnboardingTemplateDto {
  id: string;
  name: string;
  description?: string | undefined;
  category: string;
  thumbnailUrl?: string | undefined;
  isOfficial: boolean;
  usageCount: number;
  tags?: string[] | undefined;
}

export class OnboardingWelcomeCanvasDto {
  canvasId: string;
  workspaceId: string;
}
