import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const SaveDiagramSnapshotSchema = z.object({
  nodes: z.array(z.unknown()),
  edges: z.array(z.unknown()),
});

export const GetMeetingHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['ACTIVE', 'PAUSED', 'ENDED']).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class SaveDiagramSnapshotDto extends createZodDto(SaveDiagramSnapshotSchema) {}
export class GetMeetingHistoryQueryDto extends createZodDto(GetMeetingHistoryQuerySchema) {}
