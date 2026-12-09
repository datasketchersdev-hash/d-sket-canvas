import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ApiPropertyOptional } from '@nestjs/swagger';

// ─── Schemas ─────────────────────────────────────────────────────────────────

const NotificationSettingsSchema = z.object({
  email: z.boolean().optional(),
  push: z.boolean().optional(),
});

export const UpdateUserSettingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  language: z.enum(['ko', 'en', 'ja', 'zh']).optional(),
  notifications: NotificationSettingsSchema.optional(),
  aiPromptStrategy: z.enum(['summarize', 'raw']).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class UpdateUserSettingsDto extends createZodDto(UpdateUserSettingsSchema) {}

// ─── Response DTO (no validation, kept as plain class) ───────────────────────

export class UserSettingsResponseDto {
  theme: 'light' | 'dark' | 'system';
  language: string;
  notifications: { email: boolean; push: boolean };
  aiPromptStrategy: 'summarize' | 'raw';
}
