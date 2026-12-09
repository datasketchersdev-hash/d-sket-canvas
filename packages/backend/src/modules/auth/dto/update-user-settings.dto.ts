import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { SpeechLanguage } from '../../../entities/user.entity';

// ─── Enums (re-exported for controller/service use) ───────────────────────────

export enum UserTheme {
  LIGHT = 'light',
  DARK = 'dark',
  SYSTEM = 'system',
}

export enum AiPromptStrategy {
  SUMMARIZE = 'summarize',
  RAW = 'raw',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const NotificationSettingsSchema = z.object({
  email: z.boolean().optional(),
  push: z.boolean().optional(),
});

export const UpdateUserSettingsSchema = z.object({
  theme: z.nativeEnum(UserTheme).optional(),
  language: z.string().optional(),
  notifications: NotificationSettingsSchema.optional(),
  aiPromptStrategy: z.nativeEnum(AiPromptStrategy).optional(),
  speechLanguage: z.nativeEnum(SpeechLanguage).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class UpdateUserSettingsDto extends createZodDto(UpdateUserSettingsSchema) {}

// ─── Nested DTO class (kept for Swagger type references in controllers) ───────

export class NotificationSettingsDto {
  email?: boolean;
  push?: boolean;
}

// ─── Response DTO ─────────────────────────────────────────────────────────────

export class UserSettingsResponseDto {
  theme: 'light' | 'dark' | 'system';
  language: string;
  notifications: { email: boolean; push: boolean };
  aiPromptStrategy: 'summarize' | 'raw';
  speechLanguage: SpeechLanguage;
}
