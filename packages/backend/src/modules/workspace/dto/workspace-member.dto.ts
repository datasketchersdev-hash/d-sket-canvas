import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { WorkspaceMemberRole } from '../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const AddWorkspaceMemberSchema = z.object({
  userId: z.string().uuid({ message: 'User ID must be a valid UUID' }).optional(),
  email: z.string().email({ message: 'Please provide a valid email address' }).optional(),
  role: z.nativeEnum(WorkspaceMemberRole, { message: 'Invalid workspace role' }),
});

export const UpdateWorkspaceMemberRoleSchema = z.object({
  role: z.nativeEnum(WorkspaceMemberRole, { message: 'Invalid workspace role' }),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class AddWorkspaceMemberDto extends createZodDto(AddWorkspaceMemberSchema) {}
export class UpdateWorkspaceMemberRoleDto extends createZodDto(UpdateWorkspaceMemberRoleSchema) {}

// ─── Response DTO (no validation) ────────────────────────────────────────────

export class WorkspaceMemberResponseDto {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceMemberRole;
  joinedAt: Date;
  invitedBy: string | null;
  user: { id: string; name: string; email: string; avatar: string | null };
}
