import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { IsNull, In } from 'typeorm';
import { isDuplicateKeyError } from '../../common/errors';
import { Comment, CommentStatus, CommentTargetType } from '../../entities/comment.entity';
import { Reaction } from '../../entities/reaction.entity';
import { Mention } from '../../entities/mention.entity';
import { User } from '../../entities/user.entity';
import { Canvas, CanvasStatus } from '../../entities/canvas.entity';
import { CanvasPermission } from '../../entities/canvas-permission.entity';
import {
  CreateCommentDto,
  UpdateCommentDto,
  QueryCommentsDto,
  CommentResponseDto,
  CommentListResponseDto,
  CommentThreadResponseDto,
  UnresolvedCountResponseDto,
  ToggleReactionResponseDto,
  ReactionResponseDto,
} from './dto';
import { PaginationHelper } from '../../common/pagination';
import { IBaseRepository } from '../../common/database';
import {
  ICommentRepository,
  COMMENT_REPOSITORY,
  REACTION_REPOSITORY,
  MENTION_REPOSITORY,
  COMMENT_CANVAS_REPOSITORY,
  COMMENT_CANVAS_PERMISSION_REPOSITORY,
  COMMENT_USER_REPOSITORY,
} from './repositories';

/**
 * Regex pattern to find @mentions in text
 */
const MENTION_REGEX = /@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

/**
 * CommentService handles comment CRUD operations
 */
@Injectable()
export class CommentService {
  private readonly logger = new Logger(CommentService.name);

  constructor(
    @Inject(COMMENT_REPOSITORY)
    private readonly commentRepository: ICommentRepository,
    @Inject(REACTION_REPOSITORY)
    private readonly reactionRepository: IBaseRepository<Reaction>,
    @Inject(MENTION_REPOSITORY)
    private readonly mentionRepository: IBaseRepository<Mention>,
    @Inject(COMMENT_USER_REPOSITORY)
    private readonly userRepository: IBaseRepository<User>,
    @Inject(COMMENT_CANVAS_REPOSITORY)
    private readonly canvasRepository: IBaseRepository<Canvas>,
    @Inject(COMMENT_CANVAS_PERMISSION_REPOSITORY)
    private readonly canvasPermissionRepository: IBaseRepository<CanvasPermission>,
  ) {}

  /**
   * #997: Assert that the user has read/write access to a canvas.
   */
  private async assertCanvasAccess(canvasId: string, userId: string): Promise<void> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, status: true },
    });

    if (!canvas || canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException('Canvas not found');
    }

    if (canvas.ownerId === userId) return;

    const permission = await this.canvasPermissionRepository.findOne({
      where: { canvasId, userId },
      select: { id: true },
    });

    if (!permission) {
      throw new ForbiddenException('You do not have access to this canvas');
    }
  }

  /**
   * Create a new comment
   */
  async createComment(userId: string, dto: CreateCommentDto): Promise<CommentResponseDto> {
    await this.assertCanvasAccess(dto.canvasId, userId);

    if (dto.parentId) {
      const parent = await this.commentRepository.findOne({
        where: { id: dto.parentId, deletedAt: IsNull() },
      });
      if (!parent) {
        throw new NotFoundException('Parent comment not found');
      }
      if (parent.canvasId !== dto.canvasId) {
        throw new BadRequestException('Parent comment is from a different canvas');
      }
    }

    const savedComment = await this.commentRepository.create({
      content: dto.content,
      canvasId: dto.canvasId,
      authorId: userId,
      parentId: dto.parentId || null,
      targetType: dto.targetType || CommentTargetType.CANVAS,
      targetId: dto.targetId || null,
      nodeId: dto.targetType === CommentTargetType.NODE ? (dto.targetId ?? null) : null,
      position: dto.position || null,
      status: CommentStatus.ACTIVE,
    });

    this.logger.log(`Comment created: ${savedComment.id}`);

    await this.processMentions(savedComment, userId);

    return this.getComment(savedComment.id, userId);
  }

  /**
   * Get a single comment by ID
   */
  async getComment(id: string, userId: string): Promise<CommentResponseDto> {
    const comment = await this.commentRepository.findOne({
      where: { id, deletedAt: IsNull() },
      relations: ['author', 'resolvedBy', 'reactions', 'reactions.user', 'mentions'],
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    return this.toResponseDto(comment, userId);
  }

  /**
   * List comments for a canvas
   */
  async listComments(
    canvasId: string,
    userId: string,
    query: QueryCommentsDto,
  ): Promise<CommentListResponseDto> {
    await this.assertCanvasAccess(canvasId, userId);

    const {
      page,
      limit,
      offset: skip,
    } = PaginationHelper.normalizeParams({
      ...(query.page === undefined ? {} : { page: query.page }),
      limit: Math.min(query.limit || 50, 100),
    });

    const [comments, total] = await this.commentRepository.findTopLevelWithFilters(canvasId, {
      targetType: query.targetType,
      targetId: query.targetId,
      status: query.status,
      includeResolved: query.includeResolved,
      skip,
      limit,
    });

    // Load replies for all comments in a single query to avoid N+1
    const commentIds = comments.map(c => c.id);
    const allReplies =
      commentIds.length > 0
        ? await this.commentRepository.findAll({
            where: { parentId: In(commentIds), deletedAt: IsNull() },
            relations: ['author', 'resolvedBy', 'reactions', 'reactions.user', 'mentions'],
            order: { createdAt: 'ASC' },
            take: 50, // #960: 댓글당 답글 최대 50개 제한
          })
        : [];

    // Group replies by parent comment ID
    const repliesByParent = new Map<string, Comment[]>();
    allReplies.forEach(reply => {
      if (!reply.parentId) return;
      if (!repliesByParent.has(reply.parentId)) {
        repliesByParent.set(reply.parentId, []);
      }
      repliesByParent.get(reply.parentId)!.push(reply);
    });

    const commentsWithReplies = comments.map(comment => ({
      ...comment,
      replies: repliesByParent.get(comment.id) || [],
    }));

    return {
      items: commentsWithReplies.map(c =>
        this.toResponseDto(c as Comment & { replies: Comment[] }, userId),
      ),
      ...PaginationHelper.buildOffsetMeta(total, page, limit),
    };
  }

  /**
   * Get comment thread (comment with paginated replies)
   */
  async getCommentThread(
    id: string,
    userId: string,
    options?: { replyPage?: number; replyLimit?: number },
  ): Promise<CommentThreadResponseDto> {
    const comment = await this.getComment(id, userId);

    const page = options?.replyPage || 1;
    const limit = Math.min(options?.replyLimit || 20, 100);
    const skip = (page - 1) * limit;

    const [replies, totalReplies] = await this.commentRepository.findAndCount({
      where: { parentId: id, deletedAt: IsNull() },
      relations: ['author', 'resolvedBy', 'reactions', 'reactions.user', 'mentions'],
      order: { createdAt: 'ASC' },
      skip,
      take: limit,
    });

    return {
      comment,
      replies: replies.map(r => this.toResponseDto(r, userId)),
      hasMore: skip + replies.length < totalReplies,
      totalReplies,
    };
  }

  /**
   * Get unresolved comment count for a canvas
   */
  async getUnresolvedCount(canvasId: string, _userId: string): Promise<UnresolvedCountResponseDto> {
    const count = await this.commentRepository.count({
      canvasId,
      status: CommentStatus.ACTIVE,
      parentId: IsNull(),
      deletedAt: IsNull(),
    });

    return { count };
  }

  /**
   * Toggle a reaction (returns added flag with comment)
   */
  async toggleReaction(
    commentId: string,
    userId: string,
    emoji: string,
  ): Promise<ToggleReactionResponseDto> {
    const comment = await this.commentRepository.findOne({
      where: { id: commentId, deletedAt: IsNull() },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    // #272: Atomic toggle — DELETE then conditionally INSERT
    const affected = await this.reactionRepository.deleteBy({ commentId, userId, emoji });
    let added = false;
    if (affected === 0) {
      try {
        await this.reactionRepository.create({ commentId, userId, emoji });
        added = true;
        this.logger.log(`Reaction added: ${emoji} to comment ${commentId}`);
      } catch (err: unknown) {
        // #530: Concurrent insert wins gracefully — no-op
        if (!isDuplicateKeyError(err)) throw err;
        this.logger.warn(`toggleReaction concurrent insert ignored for comment ${commentId}`);
      }
    } else {
      this.logger.log(`Reaction removed: ${emoji} from comment ${commentId}`);
    }

    const updatedComment = await this.getComment(commentId, userId);
    return { added, comment: updatedComment };
  }

  /**
   * Update a comment
   */
  async updateComment(
    id: string,
    userId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    const comment = await this.commentRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    await this.assertCanvasAccess(comment.canvasId, userId);

    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    const updateData: Partial<Comment> = {};

    if (dto.content !== undefined) {
      updateData.content = dto.content;
      updateData.isEdited = true;
      comment.content = dto.content; // needed for processMentions

      await this.mentionRepository.deleteBy({ commentId: id });
      await this.processMentions(comment, userId);
    }

    if (dto.position !== undefined) {
      updateData.position = dto.position;
    }

    if (Object.keys(updateData).length > 0) {
      await this.commentRepository.update(id, updateData);
    }

    this.logger.log(`Comment updated: ${id}`);

    return this.getComment(id, userId);
  }

  /**
   * Delete a comment (soft delete)
   */
  async deleteComment(id: string, userId: string): Promise<void> {
    const comment = await this.commentRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    await this.assertCanvasAccess(comment.canvasId, userId);

    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    // #1029: update() avoids save() nullable FK issue
    await this.commentRepository.update(id, {
      deletedAt: new Date(),
      status: CommentStatus.DELETED,
    });

    this.logger.log(`Comment deleted: ${id}`);
  }

  /**
   * Resolve or unresolve a comment
   */
  async resolveComment(id: string, userId: string, resolved = true): Promise<CommentResponseDto> {
    const exists = await this.commentRepository.findOne({
      where: { id, deletedAt: IsNull() },
      select: { id: true },
    });

    if (!exists) {
      throw new NotFoundException('Comment not found');
    }

    // #277: Atomic single-statement update via named repository method
    await this.commentRepository.atomicResolve(id, userId, resolved);

    this.logger.log(`Comment ${resolved ? 'resolved' : 'unresolved'}: ${id}`);

    return this.getComment(id, userId);
  }

  /**
   * Add a reaction to a comment
   */
  // #600: Delegates to toggleReaction
  async addReaction(commentId: string, userId: string, emoji: string): Promise<CommentResponseDto> {
    const result = await this.toggleReaction(commentId, userId, emoji);
    return result.comment;
  }

  /**
   * Remove a reaction from a comment
   */
  async removeReaction(
    commentId: string,
    userId: string,
    emoji: string,
  ): Promise<CommentResponseDto> {
    await this.reactionRepository.deleteBy({ commentId, userId, emoji });
    this.logger.log(`Reaction removed: ${emoji} from comment ${commentId}`);
    return this.getComment(commentId, userId);
  }

  /**
   * Process @mentions in comment content
   */
  private async processMentions(comment: Comment, authorId: string): Promise<void> {
    const matches = comment.content.matchAll(MENTION_REGEX);
    const mentionedUserIds = new Set<string>();

    for (const match of matches) {
      const mentionedUserId = match[1];
      if (mentionedUserId) mentionedUserIds.add(mentionedUserId.toLowerCase());
    }

    if (mentionedUserIds.size === 0) return;

    // #1032: FE sends @<userId> (UUID) — look up by id
    const users = await this.userRepository.findAll({
      where: { id: In(Array.from(mentionedUserIds)) },
    });

    // #83: Batch save mentions
    const mentionData = users
      .filter(user => user.id !== authorId)
      .map(user => ({
        commentId: comment.id,
        mentionedUserId: user.id,
        mentionedById: authorId,
      }));

    if (mentionData.length > 0) {
      await this.mentionRepository.createMany(mentionData);
      this.logger.log(`${mentionData.length} mentions created in comment ${comment.id}`);
    }
  }

  /**
   * Get comments by node ID
   */
  async getCommentsByNode(
    canvasId: string,
    nodeId: string,
    userId: string,
  ): Promise<CommentResponseDto[]> {
    const comments = await this.commentRepository.findAll({
      where: {
        canvasId,
        nodeId,
        deletedAt: IsNull(),
        parentId: IsNull(),
      },
      relations: ['author', 'resolvedBy', 'reactions', 'reactions.user', 'mentions'],
      order: { createdAt: 'ASC' },
    });

    return comments.map(c => this.toResponseDto(c, userId));
  }

  /**
   * Convert entity to response DTO
   */
  private toResponseDto(
    comment: Comment & { replies?: Comment[] },
    currentUserId: string,
  ): CommentResponseDto {
    const reactionGroups = new Map<
      string,
      { count: number; userIds: string[]; hasReacted: boolean }
    >();

    for (const reaction of comment.reactions || []) {
      const group = reactionGroups.get(reaction.emoji) || {
        count: 0,
        userIds: [],
        hasReacted: false,
      };
      group.count++;
      group.userIds.push(reaction.userId);
      if (reaction.userId === currentUserId) {
        group.hasReacted = true;
      }
      reactionGroups.set(reaction.emoji, group);
    }

    const reactions: ReactionResponseDto[] = Array.from(reactionGroups.entries()).map(
      ([emoji, data]) => ({
        emoji,
        count: data.count,
        userIds: data.userIds,
        hasReacted: data.hasReacted,
      }),
    );

    return {
      id: comment.id,
      content: comment.content,
      canvasId: comment.canvasId,
      author: {
        id: comment.author.id,
        name: comment.author.name,
        avatarUrl: comment.author.avatar || undefined,
      },
      parentId: comment.parentId || undefined,
      targetType: comment.targetType,
      targetId: comment.targetId || undefined,
      nodeId: comment.nodeId || undefined,
      position: comment.position || undefined,
      status: comment.status,
      isEdited: comment.isEdited,
      replyCount: comment.replyCount,
      reactionCount: comment.reactionCount,
      reactions,
      mentionedUserIds: (comment.mentions || []).map(m => m.mentionedUserId),
      replies: comment.replies?.map(r => this.toResponseDto(r, currentUserId)),
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
      resolvedAt: comment.resolvedAt || undefined,
      resolvedBy: comment.resolvedBy
        ? {
            id: comment.resolvedBy.id,
            name: comment.resolvedBy.name,
            avatarUrl: comment.resolvedBy.avatar || undefined,
          }
        : undefined,
    };
  }
}
