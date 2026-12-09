import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const couponCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{3,31}$/);
const surveyAnswers = z.object({
  role: z.enum(['product', 'engineering', 'design', 'operations', 'education', 'other']).optional(),
  meetingType: z.enum(['team', 'project', 'customer', 'interview', 'class', 'other']).optional(),
  frequency: z.enum(['rare', 'monthly', 'weekly_low', 'weekly_high']).optional(),
  attendees: z.enum(['solo', 'small', 'medium', 'large']).optional(),
  workflow: z.enum(['manual', 'transcription', 'ai', 'none', 'other']).optional(),
  priority: z.enum(['flow', 'actions', 'speakers', 'share']).optional(),
}).strict();

export type BetaSurveyAnswers = z.infer<typeof surveyAnswers>;
export class RedeemBetaCouponDto extends createZodDto(z.object({ code: z.string().max(64) }).strict()) {}
export class SubmitBetaSurveyDto extends createZodDto(z.object({
  skipped: z.boolean(),
  answers: surveyAnswers.optional(),
}).strict()) {}
export class CreateBetaCouponDto extends createZodDto(z.object({
  code: couponCode,
  campaign: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  expiresAt: z.iso.datetime({ offset: true }),
  maxClaims: z.number().int().min(1).max(10000),
}).strict()) {}
