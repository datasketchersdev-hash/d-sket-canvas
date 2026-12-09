/**
 * CommentItem Component
 * Displays a single comment with reactions and actions
 */

import { memo, useState, useCallback } from 'react';
import {
  MoreHorizontal,
  Edit2,
  Trash2,
  Reply,
  Check,
  X,
  CheckCircle,
} from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import type { CommentResponse, ReactionResponse } from '@/types/comment';
import type { ReactionEmoji } from '@/lib/api/comment';
import { EMOJI_DISPLAY } from '@/lib/api/comment';
import ReactionPicker from './ReactionPicker';

export interface CommentItemProps {
  comment: CommentResponse;
  currentUserId?: string;
  isReply?: boolean;
  onReply?: (commentId: string) => void;
  onEdit?: (commentId: string, content: string) => Promise<void>;
  onDelete?: (commentId: string) => Promise<void>;
  onResolve?: (commentId: string) => Promise<void>;
  onUnresolve?: (commentId: string) => Promise<void>;
  onToggleReaction?: (commentId: string, emoji: ReactionEmoji) => Promise<void>;
  onViewThread?: (commentId: string) => void;
}

/**
 * Format relative time
 */
function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  return date.toLocaleDateString();
}

/**
 * Render content with @mentions highlighted
 */
function renderContent(content: string, mentions: CommentResponse['mentions']): React.ReactNode {
  if (!mentions || mentions.length === 0) {
    return content;
  }

  const sortedMentions = [...mentions].sort((a, b) => a.startIndex - b.startIndex);
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  sortedMentions.forEach((mention, idx) => {
    // Add text before mention
    if (mention.startIndex > lastIndex) {
      parts.push(content.slice(lastIndex, mention.startIndex));
    }

    // Add mention
    parts.push(
      <span
        key={`mention-${idx}`}
        className="text-primary-500 font-medium hover:underline cursor-pointer"
      >
        @{mention.userName}
      </span>
    );

    lastIndex = mention.endIndex;
  });

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return <>{parts}</>;
}

export const CommentItem = memo(function CommentItem({
  comment,
  currentUserId,
  isReply = false,
  onReply,
  onEdit,
  onDelete,
  onResolve,
  onUnresolve,
  onToggleReaction,
  onViewThread,
}: CommentItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content);
  const [isLoading, setIsLoading] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  const isOwner = currentUserId === comment.author.id;
  const canEdit = isOwner && onEdit;
  const canDelete = isOwner && onDelete;
  const canResolve = !isReply && (onResolve || onUnresolve);

  const handleEdit = useCallback(async () => {
    if (!onEdit || editContent.trim() === comment.content) {
      setIsEditing(false);
      return;
    }

    setIsLoading(true);
    try {
      await onEdit(comment.id, editContent.trim());
      setIsEditing(false);
    } finally {
      setIsLoading(false);
    }
  }, [comment.id, comment.content, editContent, onEdit]);

  const handleDelete = useCallback(async () => {
    if (!onDelete) return;
    setIsLoading(true);
    try {
      await onDelete(comment.id);
    } finally {
      setIsLoading(false);
    }
  }, [comment.id, onDelete]);

  const handleResolve = useCallback(async () => {
    if (comment.isResolved && onUnresolve) {
      setIsLoading(true);
      try {
        await onUnresolve(comment.id);
      } finally {
        setIsLoading(false);
      }
    } else if (!comment.isResolved && onResolve) {
      setIsLoading(true);
      try {
        await onResolve(comment.id);
      } finally {
        setIsLoading(false);
      }
    }
  }, [comment.id, comment.isResolved, onResolve, onUnresolve]);

  const handleReaction = useCallback(
    async (emoji: ReactionEmoji) => {
      if (!onToggleReaction) return;
      await onToggleReaction(comment.id, emoji);
      setShowReactionPicker(false);
    },
    [comment.id, onToggleReaction]
  );

  // Reactions are already grouped by emoji from the BE (ReactionResponse[])
  const groupedReactions = comment.reactions?.reduce(
    (acc, reaction) => {
      acc[reaction.emoji] = reaction;
      return acc;
    },
    {} as Record<string, ReactionResponse>
  );

  return (
    <div
      className={cn(
        'group relative flex gap-3',
        isReply && 'ml-8 mt-2',
        comment.isResolved && 'opacity-60'
      )}
    >
      {/* Avatar */}
      <Avatar size="sm" className="flex-shrink-0 mt-0.5">
        <AvatarImage src={comment.author.avatarUrl} alt={comment.author.name} />
        <AvatarFallback>{getInitials(comment.author.name)}</AvatarFallback>
      </Avatar>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {/* Header */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[var(--color-text-primary)]">
            {comment.author.name}
          </span>
          <span className="text-xs text-[var(--color-text-tertiary)]">
            {formatTime(comment.createdAt)}
          </span>
          {comment.isResolved && (
            <span className="flex items-center gap-1 text-xs text-green-500 dark:text-green-400">
              <CheckCircle className="h-3 w-3" />
              Resolved
            </span>
          )}
        </div>

        {/* Body */}
        {isEditing ? (
          <div className="mt-2">
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className={cn(
                'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]',
                'px-3 py-2 text-sm text-[var(--color-text-primary)]',
                'focus-visible:border-[var(--color-border-strong)] focus-visible:outline-none',
                'resize-none'
              )}
              rows={3}
              autoFocus
            />
            <div className="mt-2 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsEditing(false);
                  setEditContent(comment.content);
                }}
                disabled={isLoading}
              >
                <X className="h-4 w-4" />
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleEdit}
                isLoading={isLoading}
              >
                <Check className="h-4 w-4" />
                Save
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-sm text-[var(--color-text-secondary)] whitespace-pre-wrap break-words">
            {renderContent(comment.content, comment.mentions)}
          </p>
        )}

        {/* Reactions */}
        {groupedReactions && Object.keys(groupedReactions).length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {Object.entries(groupedReactions).map(([emoji, reaction]) => {
              const isReacted = currentUserId
                ? reaction.hasReacted || reaction.userIds.includes(currentUserId)
                : reaction.hasReacted;
              return (
                <button
                  key={emoji}
                  onClick={() => handleReaction(emoji as ReactionEmoji)}
                  className={cn(
                    'flex items-center gap-1 rounded-full px-2 py-0.5 text-xs transition-colors',
                    isReacted
                      ? 'bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300'
                      : 'bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)]'
                  )}
                >
                  <span>{EMOJI_DISPLAY[emoji as ReactionEmoji] ?? emoji}</span>
                  <span>{reaction.count}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Actions */}
        <div className="mt-2 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          {onToggleReaction && (
            <div className="relative">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowReactionPicker(!showReactionPicker)}
              >
                <span className="text-base">+</span>
              </Button>
              {showReactionPicker && (
                <ReactionPicker
                  onSelect={handleReaction}
                  onClose={() => setShowReactionPicker(false)}
                />
              )}
            </div>
          )}

          {onReply && !isReply && (
            <Button variant="ghost" size="xs" onClick={() => onReply(comment.id)}>
              <Reply className="h-3.5 w-3.5" />
              Reply
            </Button>
          )}

          {comment.replyCount > 0 && onViewThread && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onViewThread(comment.id)}
            >
              {comment.replyCount} {comment.replyCount === 1 ? 'reply' : 'replies'}
            </Button>
          )}

          {(canEdit || canDelete || canResolve) && (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="ghost" size="xs">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className={cn(
                    'min-w-[160px] rounded-lg border border-[var(--color-border)]',
                    'bg-[var(--color-surface)] p-1 shadow-lg',
                    'animate-in fade-in-0 zoom-in-95'
                  )}
                  sideOffset={5}
                >
                  {canEdit && (
                    <DropdownMenu.Item
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                        'text-[var(--color-text-secondary)] outline-none',
                        'hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]'
                      )}
                      onClick={() => setIsEditing(true)}
                    >
                      <Edit2 className="h-4 w-4" />
                      Edit
                    </DropdownMenu.Item>
                  )}
                  {canResolve && (
                    <DropdownMenu.Item
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                        'text-[var(--color-text-secondary)] outline-none',
                        'hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]'
                      )}
                      onClick={handleResolve}
                    >
                      <CheckCircle className="h-4 w-4" />
                      {comment.isResolved ? 'Unresolve' : 'Resolve'}
                    </DropdownMenu.Item>
                  )}
                  {canDelete && (
                    <DropdownMenu.Item
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                        'text-error-500 outline-none',
                        'hover:bg-error-50 dark:hover:bg-error-500/10 focus:bg-error-50 dark:focus:bg-error-500/10'
                      )}
                      onClick={handleDelete}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </DropdownMenu.Item>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </div>
      </div>
    </div>
  );
});

export default CommentItem;
