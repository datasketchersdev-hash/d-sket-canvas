import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useCommentPanelVM } from '../useCommentPanelVM';

const mockList = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockResolve = vi.fn();
const mockUnresolve = vi.fn();
const mockToggleReaction = vi.fn();

vi.mock('@/lib/api/comment', () => ({
  commentApi: {
    list: (...args: unknown[]) => mockList(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    resolve: (...args: unknown[]) => mockResolve(...args),
    unresolve: (...args: unknown[]) => mockUnresolve(...args),
    toggleReaction: (...args: unknown[]) => mockToggleReaction(...args),
  },
}));

const now = '2026-01-01T00:00:00.000Z';

type MockComment = {
  id: string;
  content: string;
  canvasId: string;
  author: {
    id: string;
    name: string;
  };
  targetType: 'canvas' | 'node' | 'edge';
  status: 'active' | 'resolved' | 'deleted';
  isResolved: boolean;
  isEdited: boolean;
  replyCount: number;
  reactionCount: number;
  reactions: { emoji: string; count: number; userIds: string[]; hasReacted: boolean }[];
  mentionedUserIds: string[];
  createdAt: string;
  updatedAt: string;
  parentId?: string;
};

const toComment = (id: string, overrides: Partial<MockComment> = {}): MockComment => ({
  id,
  content: `comment ${id}`,
  canvasId: 'canvas-1',
  author: { id: 'user-1', name: 'Author' },
  targetType: 'canvas',
  status: 'active',
  isResolved: false,
  isEdited: false,
  replyCount: 0,
  reactionCount: 0,
  reactions: [],
  mentionedUserIds: [],
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

describe('useCommentPanelVM', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    mockCreate.mockResolvedValue(toComment('new'));
    mockUpdate.mockResolvedValue(toComment('updated'));
    mockDelete.mockResolvedValue(undefined);
    mockResolve.mockResolvedValue(toComment('resolved', { isResolved: true, status: 'resolved' }));
    mockUnresolve.mockResolvedValue(toComment('resolved', { isResolved: false, status: 'active' }));
    mockToggleReaction.mockResolvedValue({
      added: true,
      comment: toComment('c1', { reactionCount: 1 }),
    });
  });

  it('loads comment list with unresolved filter mapped to active status', async () => {
    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'unresolved' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });

    expect(mockList).toHaveBeenCalledWith('canvas-1', {
      status: 'active',
      targetType: undefined,
      targetId: undefined,
      page: 1,
      limit: 20,
    });
    expect(result.current.comments).toEqual([]);
  });

  it('loads comment list scoped to selected node', async () => {
    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all', selectedNodeId: 'node-1' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });

    expect(mockList).toHaveBeenCalledWith('canvas-1', expect.objectContaining({
      targetType: 'node',
      targetId: 'node-1',
    }));
  });

  it('appends comments on loadComments(append=true)', async () => {
    mockList
      .mockResolvedValueOnce({
        items: [toComment('c1')],
        total: 2,
        page: 1,
        limit: 20,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        items: [toComment('c2')],
        total: 2,
        page: 2,
        limit: 20,
        totalPages: 1,
      });

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments(1, false);
    });
    await act(async () => {
      await result.current.loadComments(2, true);
    });

    expect(result.current.comments).toEqual([toComment('c1'), toComment('c2')]);
    expect(result.current.total).toBe(2);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.page).toBe(2);
  });

  it('creates top-level comment and prepends into list', async () => {
    mockList.mockResolvedValue({
      items: [toComment('c1')],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    mockCreate.mockResolvedValue(toComment('c2', { content: 'new comment' }));

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });
    await act(async () => {
      await result.current.createComment('new comment', null);
    });

    expect(mockCreate).toHaveBeenCalledWith({
      content: 'new comment',
      targetType: 'canvas',
      targetId: undefined,
      canvasId: 'canvas-1',
      parentId: undefined,
    });
    expect(result.current.comments[0].id).toBe('c2');
    expect(result.current.total).toBe(2);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('creates reply comment and increments parent reply count', async () => {
    mockList.mockResolvedValue({
      items: [toComment('c1')],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    const reply = toComment('r1', { parentId: 'c1', replyCount: 0 });
    mockCreate.mockResolvedValue(reply);

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });
    await act(async () => {
      await result.current.createComment('reply', 'c1');
    });

    expect(mockCreate).toHaveBeenCalledWith({
      content: 'reply',
      targetType: 'canvas',
      targetId: undefined,
      canvasId: 'canvas-1',
      parentId: 'c1',
    });
    expect(result.current.comments).toEqual([{
      ...toComment('c1'),
      replyCount: 1,
    }]);
    expect(result.current.total).toBe(1);
  });

  it('updates matching comment content', async () => {
    mockList.mockResolvedValue({
      items: [toComment('c1', { content: 'old' })],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    const updated = toComment('c1', { content: 'updated' });
    mockUpdate.mockResolvedValue(updated);

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });
    await act(async () => {
      await result.current.updateComment('c1', 'updated');
    });

    expect(mockUpdate).toHaveBeenCalledWith('c1', { content: 'updated' });
    expect(result.current.comments[0].content).toBe('updated');
  });

  it('deletes comment and decrements total', async () => {
    mockList.mockResolvedValue({
      items: [toComment('c1'), toComment('c2')],
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });
    await act(async () => {
      await result.current.deleteComment('c1');
    });

    expect(mockDelete).toHaveBeenCalledWith('c1');
    expect(result.current.comments).toHaveLength(1);
    expect(result.current.total).toBe(1);
  });

  it('resolves and unresolves comment with returned server data', async () => {
    mockList.mockResolvedValue({
      items: [toComment('c1')],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });

    const resolved = toComment('c1', { status: 'resolved', isResolved: true });
    mockResolve.mockResolvedValue(resolved);
    await act(async () => {
      await result.current.resolveComment('c1');
    });
    expect(result.current.comments[0].isResolved).toBe(true);

    const unresolved = toComment('c1', { status: 'active', isResolved: false });
    mockUnresolve.mockResolvedValue(unresolved);
    await act(async () => {
      await result.current.unresolveComment('c1');
    });
    expect(result.current.comments[0].isResolved).toBe(false);
  });

  it('updates reaction payload into target comment', async () => {
    const reacted = toComment('c1', { reactionCount: 1 });
    mockList.mockResolvedValue({
      items: [toComment('c1')],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    mockToggleReaction.mockResolvedValue({
      added: true,
      comment: reacted,
    });

    const { result } = renderHook(() =>
      useCommentPanelVM({ canvasId: 'canvas-1', filter: 'all' }),
    );

    await act(async () => {
      await result.current.loadComments();
    });

    await act(async () => {
      await result.current.toggleReaction('c1', 'thumbsUp');
    });

    expect(mockToggleReaction).toHaveBeenCalledWith('c1', 'thumbsUp');
    expect(result.current.comments[0].reactionCount).toBe(1);
  });
});
