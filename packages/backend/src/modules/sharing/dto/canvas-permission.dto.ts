import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CanvasPermissionRole } from '../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const AddCanvasPermissionSchema = z.object({
  userId: z.string().uuid({ message: 'User ID must be a valid UUID' }).optional(),
  teamId: z.string().uuid({ message: 'Team ID must be a valid UUID' }).optional(),
  email: z.string().email({ message: 'Please provide a valid email address' }).optional(),
  role: z.nativeEnum(CanvasPermissionRole, { message: 'Invalid permission role' }),
});

export const UpdateCanvasPermissionSchema = z.object({
  role: z.nativeEnum(CanvasPermissionRole, { message: 'Invalid permission role' }),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class AddCanvasPermissionDto extends createZodDto(AddCanvasPermissionSchema) {}
export class UpdateCanvasPermissionDto extends createZodDto(UpdateCanvasPermissionSchema) {}

// ─── Shared sub-DTOs ─────────────────────────────────────────────────────────

export class PermissionUserDto {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

export class PermissionTeamDto {
  id: string;
  name: string;
}

export class GrantedByDto {
  id: string;
  name: string;
}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class CanvasPermissionResponseDto {
  id: string;
  canvasId: string;
  userId: string | null;
  teamId: string | null;
  role: CanvasPermissionRole;
  grantedAt: Date;
  expiresAt: Date | null;
  user?: PermissionUserDto | undefined;
  team?: PermissionTeamDto | undefined;
  grantedBy: GrantedByDto;
}

export class CanvasPermissionsListResponseDto {
  permissions: CanvasPermissionResponseDto[];
  owner: PermissionUserDto;
}
