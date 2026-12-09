import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Canvas, Workspace, CanvasPermission, WorkspaceMember, TeamMember } from '../../entities';
import { PermissionService } from './permission.service';
import {
  PermissionGuard,
  CanvasPermissionGuard,
  WorkspacePermissionGuard,
} from './guards/permission.guard';
import {
  PERMISSION_CANVAS_REPOSITORY,
  PERMISSION_WORKSPACE_REPOSITORY,
  PERMISSION_CANVAS_PERMISSION_REPOSITORY,
  PERMISSION_WORKSPACE_MEMBER_REPOSITORY,
  PERMISSION_TEAM_MEMBER_REPOSITORY,
  TypeOrmPermissionCanvasRepository,
  TypeOrmPermissionWorkspaceRepository,
  TypeOrmPermissionCanvasPermissionRepository,
  TypeOrmPermissionWorkspaceMemberRepository,
  TypeOrmPermissionTeamMemberRepository,
} from './repositories';

/**
 * Permission Module
 *
 * Provides RBAC functionality for the application.
 * This module is global to make PermissionService and guards available everywhere.
 *
 * Features:
 * - Permission service for checking access rights
 * - Permission guards for route protection
 * - Decorators for declarative permission requirements
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([Canvas, Workspace, CanvasPermission, WorkspaceMember, TeamMember]),
  ],
  providers: [
    PermissionService,
    PermissionGuard,
    CanvasPermissionGuard,
    WorkspacePermissionGuard,
    { provide: PERMISSION_CANVAS_REPOSITORY, useClass: TypeOrmPermissionCanvasRepository },
    { provide: PERMISSION_WORKSPACE_REPOSITORY, useClass: TypeOrmPermissionWorkspaceRepository },
    { provide: PERMISSION_CANVAS_PERMISSION_REPOSITORY, useClass: TypeOrmPermissionCanvasPermissionRepository },
    { provide: PERMISSION_WORKSPACE_MEMBER_REPOSITORY, useClass: TypeOrmPermissionWorkspaceMemberRepository },
    { provide: PERMISSION_TEAM_MEMBER_REPOSITORY, useClass: TypeOrmPermissionTeamMemberRepository },
  ],
  exports: [PermissionService, PermissionGuard, CanvasPermissionGuard, WorkspacePermissionGuard],
})
export class PermissionModule {}
