/**
 * CommentPanel ViewModel
 * 댓글 목록 조회/생성/수정/삭제/리액션을 컴포넌트 바깥으로 이동.
 */
import { useCallback, useState } from 'react';

import {
  commentApi,
  type ReactionEmoji,
} from '@/lib/api/comment';
import type { CommentResponse } from '@/types/comment';

export type CommentPanelFilter = 'all' | 'unresolved' | 'resolved';

export interface UseCommentPanelVMOptions {
  canvasId: string;
  filter: CommentPanelFilter;
  selectedNodeId?: string;
  pageSize?: number;
}

export interface UseCommentPanelVMResult {
  comments: CommentResponse[];
  isLoading: boolean;
  total: number;
  page: number;
  hasMore: boolean;
  loadComments: (pageNum?: number, append?: boolean) => Promise<void>;
  createComment: (content: string, replyToId?: string | null) => Promise<CommentResponse>;
  updateComment: (commentId: string, content: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  resolveComment: (commentId: string) => Promise<void>;
  unresolveComment: (commentId: string) => Promise<void>;
  toggleReaction: (commentId: string, emoji: ReactionEmoji) => Promise<void>;
}

const DEFAULT_COMMENT_LIMIT = 20;

export function useCommentPanelVM({
  canvasId,
  filter,
  selectedNodeId,
  pageSize = DEFAULT_COMMENT_LIMIT,
}: UseCommentPanelVMOptions): UseCommentPanelVMResult {
  const [comments, setComments] = useState<CommentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const loadComments = useCallback(
    async (pageNum = 1, append = false) => {
      setIsLoading(true);

      try {
        const response = await commentApi.list(canvasId, {
          status: filter === 'all' ? undefined : filter === 'resolved' ? 'resolved' : 'active',
          targetType: selectedNodeId ? 'node' : undefined,
          targetId: selectedNodeId,
          page: pageNum,
          limit: pageSize,
        });

        if (append) {
          setComments((prev) => [...prev, ...response.items]);
        } else {
          setComments(response.items);
        }

        setTotal(response.total);
        setHasMore(pageNum < response.totalPages);
        setPage(pageNum);
      } finally {
        setIsLoading(false);
      }
    },
    [canvasId, filter, selectedNodeId, pageSize]
  );

  const createComment = useCallback(
    async (content: string, replyToId: string | null = null) => {
      const dto = {
        content,
        targetType: (selectedNodeId ? 'node' : 'canvas') as 'node' | 'canvas',
        targetId: selectedNodeId,
        canvasId,
        parentId: replyToId || undefined,
      };

      const newComment = await commentApi.create(dto);

      if (replyToId) {
        setComments((prev) =>
          prev.map((c) => (c.id === replyToId ? { ...c, replyCount: c.replyCount + 1 } : c))
        );
      } else {
        setComments((prev) => [newComment, ...prev]);
        setTotal((prev) => prev + 1);
      }

      return newComment;
    },
    [canvasId, selectedNodeId]
  );

  const updateComment = useCallback(async (commentId: string, content: string) => {
    const updated = await commentApi.update(commentId, { content });
    setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)));
  }, []);

  const deleteComment = useCallback(async (commentId: string) => {
    await commentApi.delete(commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    setTotal((prev) => prev - 1);
  }, []);

  const resolveComment = useCallback(async (commentId: string) => {
    const updated = await commentApi.resolve(commentId);
    setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)));
  }, []);

  const unresolveComment = useCallback(async (commentId: string) => {
    const updated = await commentApi.unresolve(commentId);
    setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)));
  }, []);

  const toggleReaction = useCallback(async (commentId: string, emoji: ReactionEmoji) => {
    const result = await commentApi.toggleReaction(commentId, emoji);
    setComments((prev) => prev.map((c) => (c.id === commentId ? result.comment : c)));
  }, []);

  return {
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
  };
}
