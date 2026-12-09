import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const CompleteGoogleAuthSchema = z.object({
  attempt: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  termsVersion: z.string().min(1).max(100).optional(),
  password: z.string().min(1).max(100).optional(),
});

export class CompleteGoogleAuthDto extends createZodDto(CompleteGoogleAuthSchema) {}
