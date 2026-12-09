/**
 * Comment API Client
 * API client for comment and reaction management
 */

import { api } from './client';
import type {
  CommentResponse,
  CommentListResponse,
  CommentThreadResponse,
  CreateCommentRequest,
  UpdateCommentRequest,
  QueryCommentsRequest,
  ToggleReactionResponse,
} from '@/types/comment';

// ─── Re-exports for backward compatibility ────────────────────────────────────

export type {
  CommentResponse,
  CommentListResponse,
  CommentThreadResponse,
  CommentTargetType,
  CommentPosition,
  ReactionResponse,
  CreateCommentRequest,
  UpdateCommentRequest,
  QueryCommentsRequest,
} from '@/types/comment';

// ─── FE-specific types ────────────────────────────────────────────────────────

export type ReactionEmoji =
  | 'thumbsUp'
  | 'thumbsDown'
  | 'heart'
  | 'fire'
  | 'celebration'
  | 'thinking'
  | 'eyes'
  | 'rocket';

// Emoji display map
export const EMOJI_DISPLAY: Record<ReactionEmoji, string> = {
  thumbsUp: '👍',
  thumbsDown: '👎',
  heart: '❤️',
  fire: '🔥',
  celebration: '🎉',
  thinking: '🤔',
  eyes: '👀',
  rocket: '🚀',
};

// ─── API functions ────────────────────────────────────────────────────────────

/**
 * Create a new comment
 */
export async function createComment(dto: CreateCommentRequest): Promise<CommentResponse> {
  return api.post<CommentResponse>('/comments', dto);
}

/**
 * Get a comment by ID
 */
export async function getComment(id: string): Promise<CommentResponse> {
  return api.get<CommentResponse>(`/comments/${id}`);
}

/**
 * Get comment thread (comment with replies)
 */
export async function getCommentThread(
  id: string,
  options?: { replyPage?: number; replyLimit?: number }
): Promise<CommentThreadResponse> {
  const params = new URLSearchParams();
  if (options?.replyPage) params.set('replyPage', options.replyPage.toString());
  if (options?.replyLimit) params.set('replyLimit', options.replyLimit.toString());

  const query = params.toString();
  return api.get<CommentThreadResponse>(`/comments/${id}/thread${query ? `?${query}` : ''}`);
}

/**
 * List comments for a canvas
 */
export async function listComments(
  canvasId: string,
  options?: QueryCommentsRequest
): Promise<CommentListResponse> {
  const params = new URLSearchParams();

  if (options?.targetType) params.set('targetType', options.targetType);
  if (options?.targetId) params.set('targetId', options.targetId);
  if (options?.status) params.set('status', options.status);
  if (options?.includeResolved !== undefined)
    params.set('includeResolved', options.includeResolved.toString());
  if (options?.page) params.set('page', options.page.toString());
  if (options?.limit) params.set('limit', options.limit.toString());

  const queryString = params.toString();
  return api.get<CommentListResponse>(
    `/comments/canvas/${canvasId}${queryString ? `?${queryString}` : ''}`
  );
}

/**
 * Update a comment
 */
export async function updateComment(
  id: string,
  dto: UpdateCommentRequest
): Promise<CommentResponse> {
  return api.put<CommentResponse>(`/comments/${id}`, dto);
}

/**
 * Delete a comment
 */
export async function deleteComment(id: string): Promise<void> {
  await api.delete(`/comments/${id}`);
}

/**
 * Resolve a comment thread
 */
export async function resolveComment(id: string): Promise<CommentResponse> {
  return api.post<CommentResponse>(`/comments/${id}/resolve`, { resolved: true });
}

/**
 * Unresolve a comment thread
 */
export async function unresolveComment(id: string): Promise<CommentResponse> {
  return api.post<CommentResponse>(`/comments/${id}/resolve`, { resolved: false });
}

/**
 * Toggle a reaction (add if not exists, remove if exists)
 */
export async function toggleReaction(
  commentId: string,
  emoji: string
): Promise<ToggleReactionResponse> {
  return api.post<ToggleReactionResponse>(`/comments/${commentId}/reactions/toggle`, { emoji });
}

/**
 * Parse @mentions from comment content
 */
export function parseMentions(content: string): string[] {
  const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
  const matches: string[] = [];
  let match;

  while ((match = mentionRegex.exec(content)) !== null) {
    const username = match[1];
    if (username) matches.push(username);
  }

  return matches;
}

/**
 * Get unresolved comment count for a canvas
 */
export async function getUnresolvedCount(canvasId: string): Promise<{ count: number }> {
  return api.get<{ count: number }>(`/comments/canvas/${canvasId}/unresolved-count`);
}

// Export API namespace
export const commentApi = {
  create: createComment,
  get: getComment,
  getThread: getCommentThread,
  list: listComments,
  update: updateComment,
  delete: deleteComment,
  resolve: resolveComment,
  unresolve: unresolveComment,
  toggleReaction,
  parseMentions,
  getUnresolvedCount,
};
