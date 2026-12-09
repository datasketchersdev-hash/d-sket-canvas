import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { TeamMemberRole } from '../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const AddTeamMemberSchema = z.object({
  userId: z.string().uuid({ message: 'User ID must be a valid UUID' }).optional(),
  email: z.string().email({ message: 'Please provide a valid email address' }).optional(),
  role: z.nativeEnum(TeamMemberRole, { message: 'Invalid team role' }),
});

export const UpdateTeamMemberRoleSchema = z.object({
  role: z.nativeEnum(TeamMemberRole, { message: 'Invalid team role' }),
});

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class AddTeamMemberDto extends createZodDto(AddTeamMemberSchema) {}
export class UpdateTeamMemberRoleDto extends createZodDto(UpdateTeamMemberRoleSchema) {}
export class PaginationQueryDto extends createZodDto(PaginationQuerySchema) {}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class TeamMemberResponseDto {
  id: string;
  teamId: string;
  userId: string;
  role: TeamMemberRole;
  joinedAt: Date;
  invitedBy: string | null;
  user: { id: string; name: string; email: string; avatar: string | null };
}

export class TeamMemberListResponseDto {
  items: TeamMemberResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
