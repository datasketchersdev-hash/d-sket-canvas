import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkspaceMemberRole, TeamMemberRole, CanvasPermissionRole } from '../../../entities';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum InvitationType {
  WORKSPACE = 'workspace',
  TEAM = 'team',
  CANVAS = 'canvas',
}

export enum InvitationStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  DECLINED = 'declined',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CreateInvitationSchema = z.object({
  email: z.string().email({ message: 'Please provide a valid email address' }),
  type: z.nativeEnum(InvitationType, { message: 'Invalid invitation type' }),
  workspaceId: z.string().uuid({ message: 'Workspace ID must be a valid UUID' }).optional(),
  teamId: z.string().uuid({ message: 'Team ID must be a valid UUID' }).optional(),
  canvasId: z.string().uuid({ message: 'Canvas ID must be a valid UUID' }).optional(),
  workspaceRole: z.nativeEnum(WorkspaceMemberRole, { message: 'Invalid workspace role' }).optional(),
  teamRole: z.nativeEnum(TeamMemberRole, { message: 'Invalid team role' }).optional(),
  canvasRole: z.nativeEnum(CanvasPermissionRole, { message: 'Invalid canvas role' }).optional(),
  message: z.string().max(500).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class CreateInvitationDto extends createZodDto(CreateInvitationSchema) {}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class InvitationResponseDto {
  id: string;
  token: string;
  type: InvitationType;
  status: InvitationStatus;
  email: string;
  role: string;
  message: string | null;
  expiresAt: Date;
  createdAt: Date;
  respondedAt: Date | null;
  inviter: { id: string; name: string; email: string; avatar: string | null };
  @ApiPropertyOptional({
    type: 'object',
    properties: {
      type: { type: 'string', enum: Object.values(InvitationType) },
      id: { type: 'string' },
      name: { type: 'string' },
    },
  })
  target?: { type: InvitationType; id: string; name: string } | undefined;
}

export class InvitationListResponseDto {
  items: InvitationResponseDto[];
  total: number;
}

export class AcceptInvitationResponseDto {
  message: string;
  type: InvitationType;
  resourceId: string;
  resourceName: string;
  role: string;
}
