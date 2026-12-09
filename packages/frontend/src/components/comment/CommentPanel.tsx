/**
 * CommentPanel Component
 * Sidebar panel for viewing and managing canvas comments
 *
 * 모바일(≤768px)에서는 Dialog 기반 BottomSheet로 자동 전환.
 * 데스크탑에서는 에디터 상단 네비게이션바 아래의 공통 사이드 패널 shell 사용.
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { X, MessageCircle, Filter, CheckCircle, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { EditorSidePanel } from '@/components/editor/EditorSidePanel';
import { PanelHeader } from '@/components/common/PanelHeader';
import type { CommentResponse } from '@/types/comment';
import CommentItem from './CommentItem';
import CommentInput from './CommentInput';
import type { MentionUser } from './CommentInput';
import { logger } from '@/lib/logger';
import { toast } from '@/hooks/mvvm/useToastVM';
import { Spinner } from '@/components/common/Loaders';
import { Badge } from '@d-sket/design-system';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useCommentPanelVM } from '@/hooks/mvvm/useCommentPanelVM';
import type { ReactionEmoji } from '@/lib/api/comment';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CommentPanelProps {
  canvasId: string;
  isOpen: boolean;
  onClose: () => void;
  currentUserId?: string;
  mentionUsers?: MentionUser[];
  selectedNodeId?: string;
  onCommentClick?: (comment: CommentResponse) => void;
}

type FilterType = 'all' | 'unresolved' | 'resolved';

// ─── CommentPanel ─────────────────────────────────────────────────────────────

export const CommentPanel = memo(function CommentPanel({
  canvasId,
  isOpen,
  onClose,
  currentUserId,
  mentionUsers = [],
  selectedNodeId,
  onCommentClick,
}: CommentPanelProps) {
  const { t } = useTranslation('canvas');
  const isMobile = useIsMobile();

  const [filter, setFilter] = useState<FilterType>('all');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [showNewComment, setShowNewComment] = useState(false);
  const {
    comments,
    isLoading,
    total,
    page,
    hasMore,
    loadComments,
    createComment,
    updateComment,
    deleteComment,
    resolveComment,
    unresolveComment,
    toggleReaction,
  } = useCommentPanelVM({
    canvasId,
    filter,
    selectedNodeId,
  });

  useEffect(() => {
    if (isOpen) {
      const load = async (pageNum = 1, append = false) => {
        try {
          await loadComments(pageNum, append);
        } catch (error) {
          logger.error('Failed to load comments:', error);
        }
      };
      void load();
    }
  }, [isOpen, filter, selectedNodeId, loadComments]);

  // Handle create comment
  const handleCreateComment = useCallback(
    async (content: string) => {
      try {
        await createComment(content, replyToId);

        if (replyToId) {
          setReplyToId(null);
        } else {
          setShowNewComment(false);
        }
      } catch (error) {
        logger.error('Failed to create comment:', error);
        toast.error(t('comment.error.create'));
      }
    },
    [canvasId, selectedNodeId, replyToId, t]
  );

  // Handle edit comment
  const handleEditComment = useCallback(
    async (commentId: string, content: string) => {
      try {
        await updateComment(commentId, content);
      } catch (error) {
        logger.error('Failed to edit comment:', error);
        toast.error(t('comment.error.edit'));
      }
    },
    [t]
  );

  // Handle delete comment
  const handleDeleteComment = useCallback(async (commentId: string) => {
    try {
      await deleteComment(commentId);
    } catch (error) {
      logger.error('Failed to delete comment:', error);
      toast.error(t('comment.error.delete'));
    }
  }, [t]);

  // Handle resolve/unresolve
  const handleResolve = useCallback(async (commentId: string) => {
    try {
      await resolveComment(commentId);
    } catch (error) {
      logger.error('Failed to resolve comment:', error);
      toast.error(t('comment.error.resolve'));
    }
  }, [t]);

  const handleUnresolve = useCallback(async (commentId: string) => {
    try {
      await unresolveComment(commentId);
    } catch (error) {
      logger.error('Failed to unresolve comment:', error);
      toast.error(t('comment.error.resolve'));
    }
  }, [t]);

  // Handle toggle reaction
  const handleToggleReaction = useCallback(
    async (commentId: string, emoji: ReactionEmoji) => {
      try {
        await toggleReaction(commentId, emoji);
      } catch (error) {
        logger.error('Failed to toggle reaction:', error);
        toast.error(t('comment.error.reaction'));
      }
    },
    [t]
  );

  // Load more
  const handleLoadMore = useCallback(() => {
    if (!isLoading && hasMore) {
      loadComments(page + 1, true);
    }
  }, [isLoading, hasMore, page, loadComments]);

  const unresolvedCount = comments.filter((c) => !c.isResolved && !c.parentId).length;

  // ── Shared inner content ───────────────────────────────────────────────────
  const panelInner = (
    <>
      {/* Header */}
      <PanelHeader
        icon={MessageCircle}
        title="Comments"
        badge={total > 0 ? <Badge>{total}</Badge> : null}
        actions={(
          <>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setShowNewComment(true)}
            title="New comment"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            title="Close"
            data-testid="comment-panel-close-btn"
          >
            <X className="h-4 w-4" />
          </Button>
          </>
        )}
      />

      {/* Filter tabs */}
      <div className="flex border-b border-[var(--glass-border)] px-4">
        {(['all', 'unresolved', 'resolved'] as FilterType[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors',
              filter === f
                ? 'border-[var(--color-button-selected-foreground)] text-[color:var(--color-button-selected-foreground)]'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            )}
          >
            {f === 'unresolved' && <Filter className="h-3.5 w-3.5" />}
            {f === 'resolved' && <CheckCircle className="h-3.5 w-3.5" />}
            <span className="capitalize">{f}</span>
            {f === 'unresolved' && unresolvedCount > 0 && (
              <Badge variant="warning" size="sm">{unresolvedCount}</Badge>
            )}
          </button>
        ))}
      </div>

      {/* Selected node indicator */}
      {selectedNodeId && (
        <div className="flex items-center justify-between bg-primary-50 dark:bg-primary-900/20 px-4 py-2">
          <span className="text-sm text-primary-700 dark:text-primary-300">
            Showing comments for selected node
          </span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('clearSelectedNode'))}
            className="text-xs text-[var(--color-text-primary)] hover:underline"
          >
            Show all
          </button>
        </div>
      )}

      {/* New comment input */}
      {showNewComment && (
        <div className="border-b border-[var(--color-border)] p-4">
          <CommentInput
            autoFocus
            placeholder="Write a comment..."
            onSubmit={handleCreateComment}
            onCancel={() => setShowNewComment(false)}
            mentionUsers={mentionUsers}
          />
        </div>
      )}

      {/* Comments list */}
      <div className="flex-1 overflow-y-auto p-4">
        {isLoading && comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3" role="status" aria-live="polite">
            <Spinner size="lg" />
            <p className="text-sm text-[var(--color-text-tertiary)]">
              {t('comment.loading')}
            </p>
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageCircle className="h-12 w-12 text-[var(--color-text-tertiary)]" />
            <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
              {t('comment.empty.title')}
            </p>
            <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
              {t('comment.empty.description')}
            </p>
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              onClick={() => setShowNewComment(true)}
            >
              <Plus className="h-4 w-4" />
              {t('comment.addComment')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {comments
              .filter((c) => !c.parentId) // Only show top-level comments
              .map((comment) => (
                <div
                  key={comment.id}
                  className={cn(
                    'rounded-lg border border-[var(--color-border)] p-3',
                    'transition-colors hover:border-[var(--color-border-strong)]',
                    'cursor-pointer'
                  )}
                  onClick={() => onCommentClick?.(comment)}
                >
                  <CommentItem
                    comment={comment}
                    currentUserId={currentUserId}
                    onReply={(id) => setReplyToId(id)}
                    onEdit={handleEditComment}
                    onDelete={handleDeleteComment}
                    onResolve={handleResolve}
                    onUnresolve={handleUnresolve}
                    onToggleReaction={handleToggleReaction}
                  />

                  {/* Reply input */}
                  {replyToId === comment.id && (
                    <div className="mt-3 ml-8 pl-3 border-l-2 border-[var(--color-border)]">
                      <CommentInput
                        autoFocus
                        placeholder="Write a reply..."
                        onSubmit={handleCreateComment}
                        onCancel={() => setReplyToId(null)}
                        mentionUsers={mentionUsers}
                      />
                    </div>
                  )}

                  {/* Replies preview */}
                  {comment.replyCount > 0 && (
                    <div className="mt-2 ml-8 text-xs text-[var(--color-text-tertiary)]">
                      {comment.replyCount}{' '}
                      {comment.replyCount === 1 ? 'reply' : 'replies'}
                    </div>
                  )}
                </div>
              ))}

            {/* Load more */}
            {hasMore && (
              <div className="flex justify-center pt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLoadMore}
                  isLoading={isLoading}
                >
                  Load more comments
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );

  // ── Mobile: Dialog 기반 BottomSheet ────────────────────────────────────────
  if (isMobile) {
    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent size="lg" showCloseButton={false}>
          <VisuallyHidden asChild>
            <DialogTitle>Comments</DialogTitle>
          </VisuallyHidden>
          {panelInner}
        </DialogContent>
      </Dialog>
    );
  }

  // ── Desktop: shared editor side-panel shell ───────────────────────────────

  return (
    <EditorSidePanel isOpen={isOpen}>
      {panelInner}
    </EditorSidePanel>
  );
});

export default CommentPanel;
