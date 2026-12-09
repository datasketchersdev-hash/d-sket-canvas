import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { WorkspaceMemberRole, WorkspaceSettings } from '../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const WorkspaceListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  iconUrl: z.string().nullable(),
  role: z.nativeEnum(WorkspaceMemberRole),
  memberCount: z.number(),
  canvasCount: z.number(),
  createdAt: z.date(),
});

export const WorkspaceDetailResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  iconUrl: z.string().nullable(),
  logoUrl: z.string().nullable(),
  settings: z.any(),
  isDefault: z.boolean(),
  owner: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    avatar: z.string().nullable(),
  }),
  memberCount: z.number(),
  teamCount: z.number(),
  canvasCount: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const WorkspaceListResponseSchema = z.object({
  items: z.array(WorkspaceListItemSchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Workspace List Item DTO
 */
export class WorkspaceListItemDto {
  id: string;
  name: string;
  slug: string;
  iconUrl: string | null;
  role: WorkspaceMemberRole;
  memberCount: number;
  canvasCount: number;
  createdAt: Date;
}

/**
 * Workspace Detail Response DTO
 */
export class WorkspaceDetailResponseDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconUrl: string | null;
  logoUrl: string | null;
  settings: WorkspaceSettings;
  isDefault: boolean;
  owner: {
    id: string;
    name: string;
    email: string;
    avatar: string | null;
  };
  memberCount: number;
  teamCount: number;
  canvasCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Workspace List Response DTO
 */
export class WorkspaceListResponseDto {
  items: WorkspaceListItemDto[];
  total: number;
  page: number;
  limit: number;
}
