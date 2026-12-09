import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CommentPanel } from '../CommentPanel';
import type { CommentResponse } from '@/types/comment';
// eslint-disable-next-line local/no-direct-api-call-in-component -- type-only test fixture mirrors component API types
import type { ReactionEmoji } from '@/lib/api/comment';

const mockUseIsMobile = vi.fn();
const mockLoadComments = vi.fn();
const mockCreateComment = vi.fn();
const mockUpdateComment = vi.fn();
const mockDeleteComment = vi.fn();
const mockResolveComment = vi.fn();
const mockUnresolveComment = vi.fn();
const mockToggleReaction = vi.fn();

const mockUseCommentPanelVM = vi.fn(() => ({
  comments: [],
  isLoading: false,
  total: 0,
  page: 1,
  hasMore: false,
  loadComments: mockLoadComments,
  createComment: mockCreateComment,
  updateComment: mockUpdateComment,
  deleteComment: mockDeleteComment,
  resolveComment: mockResolveComment,
  unresolveComment: mockUnresolveComment,
  toggleReaction: mockToggleReaction,
}));

const topComment: CommentResponse = {
  id: 'c1',
  content: 'Top comment',
  canvasId: 'canvas-1',
  author: { id: 'user-1', name: 'Alice' },
  targetType: 'canvas',
  status: 'active',
  isResolved: false,
  isEdited: false,
  replyCount: 2,
  reactionCount: 0,
  reactions: [],
  mentionedUserIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

vi.mock('@/hooks/mvvm/useCommentPanelVM', () => ({
  useCommentPanelVM: (...args: unknown[]) => mockUseCommentPanelVM(...args),
}));

vi.mock('@/hooks/useIsMobile', () => ({
  useIsMobile: () => mockUseIsMobile(),
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/hooks/mvvm/useToastVM', () => ({
  toast: {
    error: vi.fn(),
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
  },
}));

vi.mock('../CommentInput', () => ({
  default: ({
    placeholder,
    onSubmit,
    onCancel,
  }: {
    placeholder: string;
    onSubmit: (content: string) => Promise<void>;
    onCancel?: () => void;
  }) => (
    <div>
      <div data-testid={`mock-comment-input-${placeholder}`}>{placeholder}</div>
      <button type="button" onClick={() => onSubmit('hello')}>
        submit-comment
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          cancel-comment
        </button>
      )}
    </div>
  ),
}));

vi.mock('../CommentItem', () => ({
  default: ({
    comment,
    onReply,
    onEdit,
    onDelete,
    onResolve,
    onUnresolve,
    onToggleReaction,
  }: {
    comment: { id: string; content: string };
    onReply?: (id: string) => void;
    onEdit?: (id: string, content: string) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    onResolve?: (id: string) => Promise<void>;
    onUnresolve?: (id: string) => Promise<void>;
    onToggleReaction?: (id: string, emoji: ReactionEmoji) => Promise<void>;
  }) => (
    <div>
      <span>{comment.content}</span>
      <button type="button" onClick={() => onReply?.(comment.id)}>
        reply
      </button>
      <button type="button" onClick={() => onEdit?.(comment.id, 'edited')}>
        edit
      </button>
      <button type="button" onClick={() => onDelete?.(comment.id)}>
        delete
      </button>
      <button type="button" onClick={() => onResolve?.(comment.id)}>
        resolve
      </button>
      <button type="button" onClick={() => onUnresolve?.(comment.id)}>
        unresolve
      </button>
      <button type="button" onClick={() => onToggleReaction?.(comment.id, 'thumbsUp')}>
        reaction
      </button>
    </div>
  ),
}));

describe('CommentPanel', () => {
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseIsMobile.mockReturnValue(false);
    mockLoadComments.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    mockCreateComment.mockResolvedValue(topComment);
    mockUpdateComment.mockResolvedValue(topComment);
    mockDeleteComment.mockResolvedValue(undefined);
    mockResolveComment.mockResolvedValue(topComment);
    mockUnresolveComment.mockResolvedValue(topComment);
    mockToggleReaction.mockResolvedValue(undefined);
    mockUseCommentPanelVM.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loads comments when opened', async () => {
    mockUseCommentPanelVM.mockReturnValue({
      comments: [],
      isLoading: true,
      total: 0,
      page: 1,
      hasMore: false,
      loadComments: mockLoadComments,
      createComment: mockCreateComment,
      updateComment: mockUpdateComment,
      deleteComment: mockDeleteComment,
      resolveComment: mockResolveComment,
      unresolveComment: mockUnresolveComment,
      toggleReaction: mockToggleReaction,
    });

    render(<CommentPanel canvasId="canvas-1" isOpen={true} onClose={onClose} />);

    await waitFor(() => expect(mockLoadComments).toHaveBeenCalledWith(1, false));
    expect(screen.getByText('Comments')).toBeTruthy();
  });

  it('calls onClose when close button clicked', async () => {
    mockUseCommentPanelVM.mockReturnValue({
      comments: [topComment],
      isLoading: false,
      total: 1,
      page: 1,
      hasMore: false,
      loadComments: mockLoadComments,
      createComment: mockCreateComment,
      updateComment: mockUpdateComment,
      deleteComment: mockDeleteComment,
      resolveComment: mockResolveComment,
      unresolveComment: mockUnresolveComment,
      toggleReaction: mockToggleReaction,
    });

    render(<CommentPanel canvasId="canvas-1" isOpen={true} onClose={onClose} />);

    await userEvent.click(screen.getByTestId('comment-panel-close-btn'));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders empty state and opens composer', async () => {
    mockUseCommentPanelVM.mockReturnValue({
      comments: [],
      isLoading: false,
      total: 0,
      page: 1,
      hasMore: false,
      loadComments: mockLoadComments,
      createComment: mockCreateComment.mockResolvedValue(topComment),
      updateComment: mockUpdateComment,
      deleteComment: mockDeleteComment,
      resolveComment: mockResolveComment,
      unresolveComment: mockUnresolveComment,
      toggleReaction: mockToggleReaction,
    });

    render(<CommentPanel canvasId="canvas-1" isOpen={true} onClose={onClose} />);

    expect(screen.getByText('comment.empty.title')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'comment.addComment' }));
    expect(screen.getByTestId('mock-comment-input-Write a comment...')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'submit-comment' }));

    expect(mockCreateComment).toHaveBeenCalledWith('hello', null);
  });

  it('dispatches item actions to VM methods', async () => {
    mockUseCommentPanelVM.mockReturnValue({
      comments: [topComment],
      isLoading: false,
      total: 1,
      page: 1,
      hasMore: true,
      loadComments: mockLoadComments,
      createComment: mockCreateComment,
      updateComment: mockUpdateComment.mockResolvedValue(topComment),
      deleteComment: mockDeleteComment,
      resolveComment: mockResolveComment,
      unresolveComment: mockUnresolveComment,
      toggleReaction: mockToggleReaction.mockResolvedValue({}),
    });

    render(<CommentPanel canvasId="canvas-1" isOpen={true} onClose={onClose} />);

    expect(screen.getByText('Top comment')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Load more comments' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'reply' }));
    expect(screen.getByTestId('mock-comment-input-Write a reply...')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'submit-comment' }));
    expect(mockCreateComment).toHaveBeenCalledWith('hello', 'c1');

    await userEvent.click(screen.getByRole('button', { name: 'edit' }));
    await userEvent.click(screen.getByRole('button', { name: 'delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'resolve' }));
    await userEvent.click(screen.getByRole('button', { name: 'unresolve' }));
    await userEvent.click(screen.getByRole('button', { name: 'reaction' }));

    expect(mockCreateComment).toHaveBeenCalledTimes(1);
    expect(mockUpdateComment).toHaveBeenCalledWith('c1', 'edited');
    expect(mockDeleteComment).toHaveBeenCalledWith('c1');
    expect(mockResolveComment).toHaveBeenCalledWith('c1');
    expect(mockUnresolveComment).toHaveBeenCalledWith('c1');
    expect(mockToggleReaction).toHaveBeenCalledWith('c1', 'thumbsUp');
  });

  it('loads more comments when requested', async () => {
    mockUseCommentPanelVM.mockReturnValue({
      comments: [topComment],
      isLoading: false,
      total: 2,
      page: 1,
      hasMore: true,
      loadComments: mockLoadComments,
      createComment: mockCreateComment,
      updateComment: mockUpdateComment,
      deleteComment: mockDeleteComment,
      resolveComment: mockResolveComment,
      unresolveComment: mockUnresolveComment,
      toggleReaction: mockToggleReaction,
    });

    render(<CommentPanel canvasId="canvas-1" isOpen={true} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Load more comments' }));
    expect(mockLoadComments).toHaveBeenCalledWith(2, true);
  });
});
