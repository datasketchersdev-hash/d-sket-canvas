/**
 * Comment types — mirrors BE CommentResponseDto
 * Source: packages/backend/src/modules/comment/dto/comment.dto.ts
 */

// ─── Enums ────────────────────────────────────────────────────────────────────

/** BE: CommentStatus enum */
export type CommentStatus = 'active' | 'resolved' | 'deleted';

/** BE: CommentTargetType enum */
export type CommentTargetType = 'canvas' | 'node' | 'edge';

// ─── Sub-types ────────────────────────────────────────────────────────────────

/**
 * Author information — mirrors AuthorResponseDto
 */
export interface AuthorResponse {
  id: string;
  name: string;
  avatarUrl?: string;
}

/**
 * Canvas position for positioned comments — mirrors PositionDto
 */
export interface CommentPosition {
  x: number;
  y: number;
}

/**
 * Grouped reaction — mirrors ReactionResponseDto
 * Reactions are grouped by emoji on the BE side.
 */
export interface ReactionResponse {
  emoji: string;
  count: number;
  /** IDs of users who reacted with this emoji */
  userIds: string[];
  /** Whether the current authenticated user has reacted */
  hasReacted: boolean;
}

// ─── Core response types ──────────────────────────────────────────────────────

/**
 * Full comment response — mirrors CommentResponseDto (13+ fields)
 *
 * Field notes:
 * - `status`     BE canonical field; use `status === 'resolved'` for resolved check
 * - `isResolved` FE convenience alias derived from status (populated by API layer)
 * - `targetId`   Generic target element ID (node or edge)
 * - `nodeId`     Alias for targetId when targetType === 'node' (populated by API layer)
 * - `mentionedUserIds` Raw user ID list from BE
 * - `mentions`   Enriched mention objects built from mentionedUserIds (populated by API layer)
 */
export interface CommentResponse {
  id: string;
  content: string;
  canvasId: string;
  author: AuthorResponse;

  /** Parent comment ID — present only on replies */
  parentId?: string;

  targetType: CommentTargetType;

  /** Generic target element ID (node ID or edge ID) */
  targetId?: string;

  /** Shorthand alias: populated when targetType === 'node' */
  nodeId?: string;

  position?: CommentPosition;

  /** BE canonical status field */
  status: CommentStatus;

  /** FE convenience: true when status === 'resolved' */
  isResolved: boolean;

  /** Whether the comment content has been edited after creation */
  isEdited: boolean;

  replyCount: number;
  reactionCount: number;

  /** Reactions grouped by emoji */
  reactions: ReactionResponse[];

  /** IDs of @mentioned users */
  mentionedUserIds: string[];

  /** Enriched mention objects with position data (built client-side from content) */
  mentions?: MentionRange[];

  /** Nested replies — only present in thread responses */
  replies?: CommentResponse[];

  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolvedBy?: AuthorResponse;
}

/**
 * A parsed @mention with character range in the comment content
 */
export interface MentionRange {
  userId: string;
  userName: string;
  startIndex: number;
  endIndex: number;
}

// ─── List / Thread response types ────────────────────────────────────────────

/** mirrors CommentListResponseDto */
export interface CommentListResponse {
  items: CommentResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** mirrors CommentThreadResponseDto */
export interface CommentThreadResponse {
  comment: CommentResponse;
  replies: CommentResponse[];
  hasMore: boolean;
  totalReplies: number;
}

/** mirrors ToggleReactionResponseDto */
export interface ToggleReactionResponse {
  added: boolean;
  comment: CommentResponse;
}

// ─── Request / Query types ────────────────────────────────────────────────────

export interface CreateCommentRequest {
  content: string;
  canvasId: string;
  parentId?: string;
  targetType?: CommentTargetType;
  targetId?: string;
  position?: CommentPosition;
}

export interface UpdateCommentRequest {
  content?: string;
  position?: CommentPosition;
}

export interface QueryCommentsRequest {
  targetType?: CommentTargetType;
  targetId?: string;
  status?: CommentStatus;
  includeResolved?: boolean;
  page?: number;
  limit?: number;
}
