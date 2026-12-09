import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';

import { CommentService } from './comment.service';
import { Comment, CommentStatus, CommentTargetType } from '../../entities/comment.entity';
import { Reaction } from '../../entities/reaction.entity';
import { Mention } from '../../entities/mention.entity';
import { User } from '../../entities/user.entity';
import { Canvas, CanvasStatus } from '../../entities/canvas.entity';
import { CanvasPermission } from '../../entities/canvas-permission.entity';
import { CreateCommentDto, UpdateCommentDto, QueryCommentsDto } from './dto';

describe('CommentService', () => {
  let service: CommentService;
  let commentRepository: jest.Mocked<Repository<Comment>>;
  let reactionRepository: jest.Mocked<Repository<Reaction>>;
  let mentionRepository: jest.Mocked<Repository<Mention>>;
  let userRepository: jest.Mocked<Repository<User>>;
  let canvasRepository: jest.Mocked<Repository<Canvas>>;
  let canvasPermissionRepository: jest.Mocked<Repository<CanvasPermission>>;

  const mockUserId = 'user-123';
  const mockAuthorId = 'author-456';
  const mockCanvasId = 'canvas-789';
  const mockCommentId = 'comment-abc';
  const mockParentId = 'parent-def';

  const mockUser: User = {
    id: mockUserId,
    email: 'test@example.com',
    name: 'Test User',
    avatar: 'https://avatar.url',
  } as User;

  const mockAuthor: User = {
    id: mockAuthorId,
    email: 'author@example.com',
    name: 'Author User',
    avatar: 'https://author.url',
  } as User;

  const mockComment: Partial<Comment> = {
    id: mockCommentId,
    content: 'This is a test comment',
    canvasId: mockCanvasId,
    authorId: mockAuthorId,
    author: mockAuthor,
    parentId: null,
    targetType: CommentTargetType.CANVAS,
    targetId: null,
    nodeId: null,
    position: null,
    status: CommentStatus.ACTIVE,
    isEdited: false,
    replyCount: 0,
    reactionCount: 0,
    reactions: [],
    mentions: [],
    replies: [],
    resolvedAt: null,
    resolvedById: null,
    resolvedBy: null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const mockCommentRepository = {
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      findOne: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const mockReactionRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn(),
    };

    const mockMentionRepository = {
      create: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
    };

    const mockUserRepository = {
      find: jest.fn(),
    };

    // #997: Canvas repository mock — returns canvas owned by mockUserId by default
    // so assertCanvasAccess() passes in all existing tests.
    const mockCanvasRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: mockCanvasId,
        ownerId: mockUserId,
        status: CanvasStatus.ACTIVE,
      } as Partial<Canvas>),
    };

    const mockCanvasPermissionRepository = {
      findOne: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommentService,
        { provide: getRepositoryToken(Comment), useValue: mockCommentRepository },
        { provide: getRepositoryToken(Reaction), useValue: mockReactionRepository },
        { provide: getRepositoryToken(Mention), useValue: mockMentionRepository },
        { provide: getRepositoryToken(User), useValue: mockUserRepository },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
        { provide: getRepositoryToken(CanvasPermission), useValue: mockCanvasPermissionRepository },
      ],
    }).compile();

    service = module.get<CommentService>(CommentService);
    commentRepository = module.get(getRepositoryToken(Comment));
    reactionRepository = module.get(getRepositoryToken(Reaction));
    mentionRepository = module.get(getRepositoryToken(Mention));
    userRepository = module.get(getRepositoryToken(User));
    canvasRepository = module.get(getRepositoryToken(Canvas));
    canvasPermissionRepository = module.get(getRepositoryToken(CanvasPermission));
  });

  describe('createComment', () => {
    const createDto: CreateCommentDto = {
      content: 'New comment',
      canvasId: mockCanvasId,
      targetType: CommentTargetType.CANVAS,
    };

    it('should create a comment successfully', async () => {
      const newComment = { ...mockComment, content: createDto.content } as Comment;
      commentRepository.create.mockReturnValue(newComment);
      commentRepository.save.mockResolvedValue(newComment);
      commentRepository.findOne.mockResolvedValue(newComment);
      userRepository.find.mockResolvedValue([]);

      const result = await service.createComment(mockUserId, createDto);

      expect(result).toBeDefined();
      expect(result.content).toBe(createDto.content);
      expect(commentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: createDto.content,
          canvasId: createDto.canvasId,
          authorId: mockUserId,
        }),
      );
      expect(commentRepository.save).toHaveBeenCalled();
    });

    it('should create a comment with parent', async () => {
      const parentComment = { ...mockComment, id: mockParentId } as Comment;
      const dtoWithParent = { ...createDto, parentId: mockParentId };
      const newComment = {
        ...mockComment,
        content: createDto.content,
        parentId: mockParentId,
      } as Comment;

      commentRepository.findOne
        .mockResolvedValueOnce(parentComment)
        .mockResolvedValueOnce(newComment);
      commentRepository.create.mockReturnValue(newComment);
      commentRepository.save.mockResolvedValue(newComment);
      userRepository.find.mockResolvedValue([]);

      const result = await service.createComment(mockUserId, dtoWithParent);

      expect(result.parentId).toBe(mockParentId);
    });

    it('should throw NotFoundException when parent comment not found', async () => {
      const dtoWithParent = { ...createDto, parentId: mockParentId };
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.createComment(mockUserId, dtoWithParent)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException when parent is from different canvas', async () => {
      const parentComment = { ...mockComment, canvasId: 'different-canvas' } as Comment;
      const dtoWithParent = { ...createDto, parentId: mockParentId };
      commentRepository.findOne.mockResolvedValue(parentComment);

      await expect(service.createComment(mockUserId, dtoWithParent)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should process mentions in comment content', async () => {
      const mentionedId1 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      const mentionedId2 = 'ffffffff-0000-1111-2222-333333333333';
      const dtoWithMention: CreateCommentDto = {
        ...createDto,
        content: `Hello @${mentionedId1} and @${mentionedId2}`,
      };
      const newComment = { ...mockComment, content: dtoWithMention.content } as Comment;

      commentRepository.create.mockReturnValue(newComment);
      commentRepository.save.mockResolvedValue(newComment);
      commentRepository.findOne.mockResolvedValue(newComment);
      userRepository.find.mockResolvedValue([
        { ...mockUser, id: mentionedId1 },
        { ...mockUser, id: mentionedId2 },
      ]);

      await service.createComment(mockUserId, dtoWithMention);

      expect(userRepository.find).toHaveBeenCalled();
      expect(mentionRepository.create).toHaveBeenCalled();
      expect(mentionRepository.save).toHaveBeenCalled();
    });
  });

  describe('getComment', () => {
    it('should return a comment by id', async () => {
      commentRepository.findOne.mockResolvedValue(mockComment as Comment);

      const result = await service.getComment(mockCommentId, mockUserId);

      expect(result).toBeDefined();
      expect(result.id).toBe(mockCommentId);
      expect(commentRepository.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: mockCommentId }),
        }),
      );
    });

    it('should throw NotFoundException when comment not found', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.getComment(mockCommentId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should not return deleted comments', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.getComment(mockCommentId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('listComments', () => {
    const query: QueryCommentsDto = {
      page: 1,
      limit: 10,
    };

    it('should return paginated list of comments', async () => {
      const mockQueryBuilder: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockComment as Comment], 1]),
      };

      commentRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);
      commentRepository.find.mockResolvedValue([]);

      const result = await service.listComments(mockCanvasId, mockUserId, query);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBe(1);
    });

    it('should return empty list when no comments', async () => {
      const mockQueryBuilder: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };

      commentRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      const result = await service.listComments(mockCanvasId, mockUserId, query);

      expect(result.items).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('should filter by targetType', async () => {
      const queryWithTarget: QueryCommentsDto = {
        ...query,
        targetType: CommentTargetType.NODE,
      };

      const mockQueryBuilder: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };

      commentRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      await service.listComments(mockCanvasId, mockUserId, queryWithTarget);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('comment.targetType = :targetType', {
        targetType: CommentTargetType.NODE,
      });
    });

    it('should filter by status', async () => {
      const queryWithStatus: QueryCommentsDto = {
        ...query,
        status: CommentStatus.RESOLVED,
      };

      const mockQueryBuilder: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };

      commentRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder);

      await service.listComments(mockCanvasId, mockUserId, queryWithStatus);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('comment.status = :status', {
        status: CommentStatus.RESOLVED,
      });
    });
  });

  describe('updateComment', () => {
    const updateDto: UpdateCommentDto = {
      content: 'Updated content',
    };

    it('should update comment successfully', async () => {
      const updatedComment = {
        ...mockComment,
        content: updateDto.content!,
        isEdited: true,
      } as Comment;

      commentRepository.findOne
        .mockResolvedValueOnce({ ...mockComment, authorId: mockUserId } as Comment)
        .mockResolvedValueOnce(updatedComment);
      commentRepository.save.mockResolvedValue(updatedComment);
      userRepository.find.mockResolvedValue([]);

      const result = await service.updateComment(mockCommentId, mockUserId, updateDto);

      expect(result.content).toBe(updateDto.content);
      expect(commentRepository.save).toHaveBeenCalled();
    });

    it('should throw NotFoundException when comment not found', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.updateComment(mockCommentId, mockUserId, updateDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when not the author', async () => {
      commentRepository.findOne.mockResolvedValue({
        ...mockComment,
        authorId: 'different-user',
      } as Comment);

      await expect(service.updateComment(mockCommentId, mockUserId, updateDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should update position when provided', async () => {
      const updateWithPosition: UpdateCommentDto = {
        position: { x: 100, y: 200 },
      };
      const updatedComment = {
        ...mockComment,
        position: updateWithPosition.position!,
      } as Comment;

      commentRepository.findOne
        .mockResolvedValueOnce({ ...mockComment, authorId: mockUserId } as Comment)
        .mockResolvedValueOnce(updatedComment);
      commentRepository.save.mockResolvedValue(updatedComment);

      const result = await service.updateComment(mockCommentId, mockUserId, updateWithPosition);

      expect(result.position).toEqual(updateWithPosition.position);
    });

    it('should re-process mentions when content changes', async () => {
      const newUserId = 'cccccccc-dddd-eeee-ffff-000000000000';
      const dtoWithMention: UpdateCommentDto = {
        content: `Updated with @${newUserId}`,
      };

      commentRepository.findOne
        .mockResolvedValueOnce({ ...mockComment, authorId: mockUserId } as Comment)
        .mockResolvedValueOnce(mockComment as Comment);
      commentRepository.save.mockResolvedValue(mockComment as Comment);
      userRepository.find.mockResolvedValue([{ ...mockUser, id: newUserId }]);

      await service.updateComment(mockCommentId, mockUserId, dtoWithMention);

      expect(mentionRepository.delete).toHaveBeenCalledWith({
        commentId: mockCommentId,
      });
      expect(userRepository.find).toHaveBeenCalled();
    });
  });

  describe('deleteComment', () => {
    it('should delete comment successfully', async () => {
      const commentToDelete = { ...mockComment, authorId: mockUserId } as Comment;
      commentRepository.findOne.mockResolvedValue(commentToDelete);

      await service.deleteComment(mockCommentId, mockUserId);

      expect(commentRepository.update).toHaveBeenCalledWith(
        mockCommentId,
        expect.objectContaining({ status: CommentStatus.DELETED }),
      );
    });

    it('should throw NotFoundException when comment not found', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteComment(mockCommentId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when not the author', async () => {
      commentRepository.findOne.mockResolvedValue({
        ...mockComment,
        authorId: 'different-user',
      } as Comment);

      await expect(service.deleteComment(mockCommentId, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('resolveComment', () => {
    it('should resolve comment successfully', async () => {
      const resolvedComment = {
        ...mockComment,
        status: CommentStatus.RESOLVED,
        resolvedById: mockUserId,
        resolvedAt: new Date(),
      } as Comment;

      commentRepository.findOne
        .mockResolvedValueOnce(mockComment as Comment)
        .mockResolvedValueOnce(resolvedComment);
      commentRepository.save.mockResolvedValue(resolvedComment);

      const result = await service.resolveComment(mockCommentId, mockUserId, true);

      expect(result.status).toBe(CommentStatus.RESOLVED);
      expect(commentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: CommentStatus.RESOLVED,
          resolvedById: mockUserId,
        }),
      );
    });

    it('should unresolve comment successfully', async () => {
      const unresolvedComment = {
        ...mockComment,
        status: CommentStatus.ACTIVE,
        resolvedById: null,
        resolvedAt: null,
      } as Comment;

      commentRepository.findOne
        .mockResolvedValueOnce(mockComment as Comment)
        .mockResolvedValueOnce(unresolvedComment);
      commentRepository.save.mockResolvedValue(unresolvedComment);

      const result = await service.resolveComment(mockCommentId, mockUserId, false);

      expect(result.status).toBe(CommentStatus.ACTIVE);
      expect(commentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: CommentStatus.ACTIVE,
          resolvedById: null,
          resolvedAt: null,
        }),
      );
    });

    it('should throw NotFoundException when comment not found', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.resolveComment(mockCommentId, mockUserId, true)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('addReaction', () => {
    const emoji = '👍';

    it('should add reaction successfully', async () => {
      const mockReaction = {
        id: 'reaction-123',
        commentId: mockCommentId,
        userId: mockUserId,
        emoji,
      } as Reaction;

      commentRepository.findOne.mockResolvedValue(mockComment as Comment);
      reactionRepository.findOne.mockResolvedValue(null);
      reactionRepository.create.mockReturnValue(mockReaction);
      reactionRepository.save.mockResolvedValue(mockReaction);

      commentRepository.findOne.mockResolvedValueOnce(mockComment as Comment);
      commentRepository.findOne.mockResolvedValueOnce({
        ...mockComment,
        reactions: [mockReaction],
      } as Comment);

      const result = await service.addReaction(mockCommentId, mockUserId, emoji);

      expect(result).toBeDefined();
      expect(reactionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          commentId: mockCommentId,
          userId: mockUserId,
          emoji,
        }),
      );
    });

    it('should remove existing reaction when toggling', async () => {
      const existingReaction = {
        id: 'reaction-123',
        commentId: mockCommentId,
        userId: mockUserId,
        emoji,
      } as Reaction;

      commentRepository.findOne.mockResolvedValue(mockComment as Comment);
      reactionRepository.findOne.mockResolvedValue(existingReaction);
      reactionRepository.remove.mockResolvedValue(existingReaction);

      commentRepository.findOne.mockResolvedValueOnce(mockComment as Comment);
      commentRepository.findOne.mockResolvedValueOnce(mockComment as Comment);

      const result = await service.addReaction(mockCommentId, mockUserId, emoji);

      expect(result).toBeDefined();
      expect(reactionRepository.remove).toHaveBeenCalledWith(existingReaction);
    });

    it('should throw NotFoundException when comment not found', async () => {
      commentRepository.findOne.mockResolvedValue(null);

      await expect(service.addReaction(mockCommentId, mockUserId, emoji)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('removeReaction', () => {
    const emoji = '👍';

    it('should remove reaction successfully', async () => {
      const existingReaction = {
        id: 'reaction-123',
        commentId: mockCommentId,
        userId: mockUserId,
        emoji,
      } as Reaction;

      reactionRepository.findOne.mockResolvedValue(existingReaction);
      reactionRepository.remove.mockResolvedValue(existingReaction);
      commentRepository.findOne.mockResolvedValue(mockComment as Comment);

      const result = await service.removeReaction(mockCommentId, mockUserId, emoji);

      expect(result).toBeDefined();
      expect(reactionRepository.remove).toHaveBeenCalledWith(existingReaction);
    });

    it('should not fail when reaction does not exist', async () => {
      reactionRepository.findOne.mockResolvedValue(null);
      commentRepository.findOne.mockResolvedValue(mockComment as Comment);

      const result = await service.removeReaction(mockCommentId, mockUserId, emoji);

      expect(result).toBeDefined();
      expect(reactionRepository.remove).not.toHaveBeenCalled();
    });
  });

  describe('getCommentsByNode', () => {
    const nodeId = 'node-123';

    it('should return comments for a specific node', async () => {
      const nodeComments = [{ ...mockComment, nodeId } as Comment];

      commentRepository.find.mockResolvedValue(nodeComments);

      const result = await service.getCommentsByNode(mockCanvasId, nodeId, mockUserId);

      expect(result).toHaveLength(1);
      expect(commentRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            canvasId: mockCanvasId,
            nodeId,
          }),
        }),
      );
    });

    it('should return empty array when no comments found', async () => {
      commentRepository.find.mockResolvedValue([]);

      const result = await service.getCommentsByNode(mockCanvasId, nodeId, mockUserId);

      expect(result).toHaveLength(0);
    });
  });
});
