import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommentStatus, CommentTargetType } from '../../../entities/comment.entity';

// ─── Nested Schemas ───────────────────────────────────────────────────────────

export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

// ─── Input Schemas ────────────────────────────────────────────────────────────

export const CreateCommentSchema = z.object({
  content: z.string().max(10000),
  canvasId: z.string().uuid(),
  parentId: z.string().uuid().optional(),
  targetType: z.nativeEnum(CommentTargetType).default(CommentTargetType.CANVAS).optional(),
  targetId: z.string().optional(),
  position: PositionSchema.optional(),
});

export const UpdateCommentSchema = z.object({
  content: z.string().max(10000).optional(),
  position: PositionSchema.optional(),
});

export const ResolveCommentSchema = z.object({
  resolved: z.boolean().default(true).optional(),
});

export const AddReactionSchema = z.object({
  emoji: z.string().max(50),
});

export const QueryCommentsSchema = z.object({
  targetType: z.nativeEnum(CommentTargetType).optional(),
  targetId: z.string().optional(),
  status: z.nativeEnum(CommentStatus).optional(),
  includeResolved: z.coerce.boolean().default(true).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// ─── Input DTOs ───────────────────────────────────────────────────────────────

export class PositionDto extends createZodDto(PositionSchema) {}
export class CreateCommentDto extends createZodDto(CreateCommentSchema) {}
export class UpdateCommentDto extends createZodDto(UpdateCommentSchema) {}
export class ResolveCommentDto extends createZodDto(ResolveCommentSchema) {}
export class AddReactionDto extends createZodDto(AddReactionSchema) {}
export class QueryCommentsDto extends createZodDto(QueryCommentsSchema) {}

// ─── Response DTOs ────────────────────────────────────────────────────────────

export class AuthorResponseDto {
  id: string;
  name: string;
  avatarUrl?: string | undefined;
}

export class ReactionResponseDto {
  emoji: string;
  count: number;
  userIds: string[];
  hasReacted: boolean;
}

export class CommentResponseDto {
  id: string;
  content: string;
  canvasId: string;
  author: AuthorResponseDto;
  parentId?: string | undefined;
  targetType: CommentTargetType;
  targetId?: string | undefined;
  nodeId?: string | undefined;
  position?: PositionDto | undefined;
  status: CommentStatus;
  isEdited: boolean;
  replyCount: number;
  reactionCount: number;
  reactions: ReactionResponseDto[];
  mentionedUserIds: string[];
  replies?: CommentResponseDto[] | undefined;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt?: Date | undefined;
  resolvedBy?: AuthorResponseDto | undefined;
}

export class CommentListResponseDto {
  items: CommentResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class CommentThreadResponseDto {
  comment: CommentResponseDto;
  replies: CommentResponseDto[];
  hasMore: boolean;
  totalReplies: number;
}

export class UnresolvedCountResponseDto {
  count: number;
}

export class ToggleReactionResponseDto {
  added: boolean;
  comment: CommentResponseDto;
}
