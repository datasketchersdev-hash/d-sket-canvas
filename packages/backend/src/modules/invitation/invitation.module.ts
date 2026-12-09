import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Invitation,
  Workspace,
  WorkspaceMember,
  Team,
  TeamMember,
  Canvas,
  CanvasPermission,
  User,
} from '../../entities';
import { InvitationController } from './invitation.controller';
import { InvitationService } from './invitation.service';
import { PermissionModule } from '../permission/permission.module';
import {
  INVITATION_REPOSITORY,
  INVITATION_WORKSPACE_REPOSITORY,
  INVITATION_WORKSPACE_MEMBER_REPOSITORY,
  INVITATION_TEAM_REPOSITORY,
  INVITATION_TEAM_MEMBER_REPOSITORY,
  INVITATION_CANVAS_REPOSITORY,
  INVITATION_USER_REPOSITORY,
  TypeOrmInvitationRepository,
  TypeOrmInvitationWorkspaceRepository,
  TypeOrmInvitationWorkspaceMemberRepository,
  TypeOrmInvitationTeamRepository,
  TypeOrmInvitationTeamMemberRepository,
  TypeOrmInvitationCanvasRepository,
  TypeOrmInvitationUserRepository,
} from './repositories';

/**
 * Invitation Module
 *
 * This module handles all invitation-related functionality including:
 * - Creating invitations for workspaces, teams, and canvases
 * - Accepting and declining invitations
 * - Cancelling invitations
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Invitation,
      Workspace,
      WorkspaceMember,
      Team,
      TeamMember,
      Canvas,
      CanvasPermission,
      User,
    ]),
    PermissionModule,
  ],
  controllers: [InvitationController],
  providers: [
    InvitationService,
    { provide: INVITATION_REPOSITORY, useClass: TypeOrmInvitationRepository },
    { provide: INVITATION_WORKSPACE_REPOSITORY, useClass: TypeOrmInvitationWorkspaceRepository },
    { provide: INVITATION_WORKSPACE_MEMBER_REPOSITORY, useClass: TypeOrmInvitationWorkspaceMemberRepository },
    { provide: INVITATION_TEAM_REPOSITORY, useClass: TypeOrmInvitationTeamRepository },
    { provide: INVITATION_TEAM_MEMBER_REPOSITORY, useClass: TypeOrmInvitationTeamMemberRepository },
    { provide: INVITATION_CANVAS_REPOSITORY, useClass: TypeOrmInvitationCanvasRepository },
    { provide: INVITATION_USER_REPOSITORY, useClass: TypeOrmInvitationUserRepository },
  ],
  exports: [InvitationService],
})
export class InvitationModule {}
