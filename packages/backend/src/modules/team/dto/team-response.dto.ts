import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const TeamListItemSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  iconUrl: z.string().nullable(),
  color: z.string().nullable(),
  memberCount: z.number(),
  createdAt: z.date(),
});

export const TeamDetailResponseSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  iconUrl: z.string().nullable(),
  color: z.string().nullable(),
  owner: z.object({
    id: z.string().nullable(),
    name: z.string(),
    email: z.string(),
    avatar: z.string().nullable(),
  }),
  memberCount: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const TeamListResponseSchema = z.object({
  items: z.array(TeamListItemSchema),
  total: z.number(),
  page: z.number().optional(),
  limit: z.number().optional(),
  totalPages: z.number().optional(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Team List Item DTO
 */
export class TeamListItemDto {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  color: string | null;
  memberCount: number;
  createdAt: Date;
}

/**
 * Team Detail Response DTO
 */
export class TeamDetailResponseDto {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  color: string | null;
  owner: {
    id: string | null; // #1056: null when owner record not found
    name: string;
    email: string;
    avatar: string | null;
  };
  memberCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Team List Response DTO
 */
export class TeamListResponseDto {
  items: TeamListItemDto[];
  total: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}
