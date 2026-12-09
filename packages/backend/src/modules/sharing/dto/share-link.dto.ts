import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { ShareLinkRole } from '../../../entities';
import { GrantedByDto } from './canvas-permission.dto';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CreateShareLinkSchema = z.object({
  role: z.nativeEnum(ShareLinkRole, { message: 'Invalid share link role' }),
  expiresIn: z.coerce.number().int().min(3600).max(31536000).optional(),
  maxUses: z.coerce.number().int().min(1).max(10000).optional(),
  password: z.string().min(4).max(100).optional(),
});

export const VerifyShareLinkPasswordSchema = z.object({
  password: z.string().min(1, { message: 'Password is required' }),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class CreateShareLinkDto extends createZodDto(CreateShareLinkSchema) {}
export class VerifyShareLinkPasswordDto extends createZodDto(VerifyShareLinkPasswordSchema) {}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class ShareLinkCanvasSummaryDto {
  id: string;
  name: string;
  description: string | null;
}

export class ShareLinkResponseDto {
  id: string;
  canvasId: string;
  url: string;
  token: string;
  role: ShareLinkRole;
  isPasswordProtected: boolean;
  maxUses: number | null;
  useCount: number;
  expiresAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  creator: GrantedByDto;
}

export class AccessShareLinkResponseDto {
  requiresPassword: boolean;
  canvas?: ShareLinkCanvasSummaryDto;
  accessToken?: string;
  role: ShareLinkRole;
}

export class ShareViewerResponseDto {
  canvasId: string;
  title: string;
  description: string | null;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  role: ShareLinkRole;
}
