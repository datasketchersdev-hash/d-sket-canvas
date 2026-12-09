import { Module } from '@nestjs/common';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Repository } from 'typeorm';
import { Canvas, ShareLink, CanvasPermission, User, Team } from '../../entities';
import { SharingController } from './sharing.controller';
import { SharingService } from './sharing.service';
import { TypeOrmBaseRepository } from '../../common/database';

// Repository abstraction (P0 Step 3)
import {
  TypeOrmShareLinkRepository,
  SHARING_CANVAS_REPOSITORY,
  SHARE_LINK_REPOSITORY,
  SHARING_PERMISSION_REPOSITORY,
  SHARING_USER_REPOSITORY,
  SHARING_TEAM_REPOSITORY,
} from './repositories';

/**
 * Sharing Module
 *
 * This module handles all sharing-related functionality including:
 * - Share link management (create, list, revoke)
 * - Canvas permission management
 * - Public/password-protected sharing
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Canvas, ShareLink, CanvasPermission, User, Team]),
  ],
  controllers: [SharingController],
  providers: [
    SharingService,
    // Repository providers (P0 Step 3)
    TypeOrmShareLinkRepository,
    { provide: SHARE_LINK_REPOSITORY, useExisting: TypeOrmShareLinkRepository },
    {
      provide: SHARING_CANVAS_REPOSITORY,
      useFactory: (repo: Repository<Canvas>) => new TypeOrmBaseRepository<Canvas>(repo),
      inject: [getRepositoryToken(Canvas)],
    },
    {
      provide: SHARING_PERMISSION_REPOSITORY,
      useFactory: (repo: Repository<CanvasPermission>) =>
        new TypeOrmBaseRepository<CanvasPermission>(repo),
      inject: [getRepositoryToken(CanvasPermission)],
    },
    {
      provide: SHARING_USER_REPOSITORY,
      useFactory: (repo: Repository<User>) => new TypeOrmBaseRepository<User>(repo),
      inject: [getRepositoryToken(User)],
    },
    {
      provide: SHARING_TEAM_REPOSITORY,
      useFactory: (repo: Repository<Team>) => new TypeOrmBaseRepository<Team>(repo),
      inject: [getRepositoryToken(Team)],
    },
  ],
  exports: [SharingService],
})
export class SharingModule {}
