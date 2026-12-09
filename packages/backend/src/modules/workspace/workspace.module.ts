import { Module } from '@nestjs/common';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace, WorkspaceMember, User, Canvas, Team } from '../../entities';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';
import { SubscriptionModule } from '../subscription/subscription.module';
import { TypeOrmBaseRepository } from '../../common/database';

// Repository abstraction (P0 Step 4)
import {
  TypeOrmWorkspaceRepository,
  WORKSPACE_REPOSITORY,
  TypeOrmWorkspaceMemberRepository,
  WORKSPACE_MEMBER_REPOSITORY,
  TypeOrmWorkspaceCanvasRepository,
  WORKSPACE_CANVAS_REPOSITORY,
  WORKSPACE_USER_REPOSITORY,
  WORKSPACE_TEAM_REPOSITORY,
} from './repositories';

/**
 * Workspace Module
 *
 * This module handles all workspace-related functionality including:
 * - Workspace CRUD operations
 * - Workspace membership management
 * - Folder organization within workspaces
 * - Workspace settings and permissions
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Workspace, WorkspaceMember, User, Canvas, Team]),
    SubscriptionModule,
  ],
  controllers: [WorkspaceController],
  providers: [
    WorkspaceService,
    // Repository providers (P0 Step 4)
    TypeOrmWorkspaceRepository,
    { provide: WORKSPACE_REPOSITORY, useExisting: TypeOrmWorkspaceRepository },
    TypeOrmWorkspaceMemberRepository,
    { provide: WORKSPACE_MEMBER_REPOSITORY, useExisting: TypeOrmWorkspaceMemberRepository },
    {
      provide: WORKSPACE_CANVAS_REPOSITORY,
      useFactory: (repo: Repository<Canvas>) => new TypeOrmWorkspaceCanvasRepository(repo),
      inject: [getRepositoryToken(Canvas)],
    },
    {
      provide: WORKSPACE_USER_REPOSITORY,
      useFactory: (repo: Repository<User>) => new TypeOrmBaseRepository<User>(repo),
      inject: [getRepositoryToken(User)],
    },
    {
      provide: WORKSPACE_TEAM_REPOSITORY,
      useFactory: (repo: Repository<Team>) => new TypeOrmBaseRepository<Team>(repo),
      inject: [getRepositoryToken(Team)],
    },
  ],
  exports: [WorkspaceService],
})
export class WorkspaceModule {}
