import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Team, TeamMember, Workspace, WorkspaceMember, User } from '../../entities';
import { CanvasPermission } from '../../entities/canvas-permission.entity';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { SubscriptionModule } from '../subscription/subscription.module';
import {
  TEAM_REPOSITORY,
  TEAM_MEMBER_REPOSITORY,
  TEAM_WORKSPACE_REPOSITORY,
  TEAM_WORKSPACE_MEMBER_REPOSITORY,
  TEAM_USER_REPOSITORY,
  TEAM_CANVAS_PERMISSION_REPOSITORY,
  TypeOrmTeamRepository,
  TypeOrmTeamMemberRepository,
  TypeOrmTeamWorkspaceRepository,
  TypeOrmTeamWorkspaceMemberRepository,
  TypeOrmTeamUserRepository,
  TypeOrmTeamCanvasPermissionRepository,
} from './repositories';

/**
 * Team Module
 *
 * This module handles all team-related functionality including:
 * - Team CRUD operations
 * - Team membership management
 * - Team permissions
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Team,
      TeamMember,
      Workspace,
      WorkspaceMember,
      User,
      CanvasPermission,
    ]),
    SubscriptionModule,
  ],
  controllers: [TeamController],
  providers: [
    TeamService,
    { provide: TEAM_REPOSITORY, useClass: TypeOrmTeamRepository },
    { provide: TEAM_MEMBER_REPOSITORY, useClass: TypeOrmTeamMemberRepository },
    { provide: TEAM_WORKSPACE_REPOSITORY, useClass: TypeOrmTeamWorkspaceRepository },
    { provide: TEAM_WORKSPACE_MEMBER_REPOSITORY, useClass: TypeOrmTeamWorkspaceMemberRepository },
    { provide: TEAM_USER_REPOSITORY, useClass: TypeOrmTeamUserRepository },
    { provide: TEAM_CANVAS_PERMISSION_REPOSITORY, useClass: TypeOrmTeamCanvasPermissionRepository },
  ],
  exports: [TeamService],
})
export class TeamModule {}
