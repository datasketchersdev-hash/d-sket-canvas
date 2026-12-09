import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const BugCaptureSchema = z.object({
  fixtureId: z.string().optional(),
  mode: z.string().optional(),
  prompt: z.string().optional(),
  transcript: z.string().optional(),
  result: z.record(z.string(), z.unknown()).optional(),
  label: z.enum(['awkward', 'wrong', 'good']),
  reason: z.string().optional(),
  timestamp: z.string().optional(),
});

export class BugCaptureDto extends createZodDto(BugCaptureSchema) {}
