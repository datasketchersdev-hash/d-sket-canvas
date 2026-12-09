import { Module } from '@nestjs/common';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Repository } from 'typeorm';
import { CommentController } from './comment.controller';
import { CommentService } from './comment.service';
import { Comment } from '../../entities/comment.entity';
import { Reaction } from '../../entities/reaction.entity';
import { Mention } from '../../entities/mention.entity';
import { User } from '../../entities/user.entity';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasPermission } from '../../entities/canvas-permission.entity';
import { TypeOrmBaseRepository } from '../../common/database';

// Repository abstraction (P0 Step 3)
import {
  TypeOrmCommentRepository,
  COMMENT_REPOSITORY,
  REACTION_REPOSITORY,
  MENTION_REPOSITORY,
  COMMENT_CANVAS_REPOSITORY,
  COMMENT_CANVAS_PERMISSION_REPOSITORY,
  COMMENT_USER_REPOSITORY,
} from './repositories';

/**
 * Comment Module
 *
 * This module handles all comment-related functionality including:
 * - Comment CRUD operations
 * - Threaded replies
 * - Emoji reactions
 * - @mentions parsing and tracking
 * - Comment resolution workflow
 *
 * @remarks
 * Features:
 * - Comments can be attached to canvas, nodes, or edges
 * - Support for threaded discussions
 * - Position-based comments on canvas
 * - Markdown content support
 * - Automatic mention extraction and notification
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Comment, Reaction, Mention, User, Canvas, CanvasPermission]),
  ],
  controllers: [CommentController],
  providers: [
    CommentService,
    // Repository providers (P0 Step 3)
    TypeOrmCommentRepository,
    { provide: COMMENT_REPOSITORY, useExisting: TypeOrmCommentRepository },
    {
      provide: REACTION_REPOSITORY,
      useFactory: (repo: Repository<Reaction>) => new TypeOrmBaseRepository<Reaction>(repo),
      inject: [getRepositoryToken(Reaction)],
    },
    {
      provide: MENTION_REPOSITORY,
      useFactory: (repo: Repository<Mention>) => new TypeOrmBaseRepository<Mention>(repo),
      inject: [getRepositoryToken(Mention)],
    },
    {
      provide: COMMENT_CANVAS_REPOSITORY,
      useFactory: (repo: Repository<Canvas>) => new TypeOrmBaseRepository<Canvas>(repo),
      inject: [getRepositoryToken(Canvas)],
    },
    {
      provide: COMMENT_CANVAS_PERMISSION_REPOSITORY,
      useFactory: (repo: Repository<CanvasPermission>) =>
        new TypeOrmBaseRepository<CanvasPermission>(repo),
      inject: [getRepositoryToken(CanvasPermission)],
    },
    {
      provide: COMMENT_USER_REPOSITORY,
      useFactory: (repo: Repository<User>) => new TypeOrmBaseRepository<User>(repo),
      inject: [getRepositoryToken(User)],
    },
  ],
  exports: [CommentService],
})
export class CommentModule {}
