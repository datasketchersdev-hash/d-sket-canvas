import {
  Injectable,
  Logger,
  Inject,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsNull, DataSource } from 'typeorm';
import { isDuplicateKeyError } from '../../common/errors';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import {
  Invitation,
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  Team,
  TeamMember,
  TeamMemberRole,
  Canvas,
  CanvasPermission,
  CanvasPermissionRole,
  InvitationRole,
  User,
} from '../../entities';
import { PermissionService } from '../permission';
import { InvitationEventType, InvitationAcceptedEvent } from '../../common/events';
import {
  CreateInvitationDto,
  InvitationResponseDto,
  InvitationListResponseDto,
  AcceptInvitationResponseDto,
  InvitationType,
  InvitationStatus,
} from './dto';
import {
  INVITATION_REPOSITORY,
  INVITATION_WORKSPACE_REPOSITORY,
  INVITATION_WORKSPACE_MEMBER_REPOSITORY,
  INVITATION_TEAM_REPOSITORY,
  INVITATION_TEAM_MEMBER_REPOSITORY,
  INVITATION_CANVAS_REPOSITORY,
  INVITATION_USER_REPOSITORY,
  IInvitationRepository,
  IInvitationWorkspaceRepository,
  IInvitationWorkspaceMemberRepository,
  IInvitationTeamRepository,
  IInvitationTeamMemberRepository,
  IInvitationCanvasRepository,
  IInvitationUserRepository,
} from './repositories';

/**
 * Invitation Service
 *
 * Handles invitations to workspaces, teams, and canvases.
 */
@Injectable()
export class InvitationService {
  private readonly logger = new Logger(InvitationService.name);
  private readonly INVITATION_EXPIRY_DAYS = 7;

  constructor(
    @Inject(INVITATION_REPOSITORY)
    private readonly invitationRepository: IInvitationRepository,
    @Inject(INVITATION_WORKSPACE_REPOSITORY)
    private readonly workspaceRepository: IInvitationWorkspaceRepository,
    @Inject(INVITATION_WORKSPACE_MEMBER_REPOSITORY)
    private readonly workspaceMemberRepository: IInvitationWorkspaceMemberRepository,
    @Inject(INVITATION_TEAM_REPOSITORY)
    private readonly teamRepository: IInvitationTeamRepository,
    @Inject(INVITATION_TEAM_MEMBER_REPOSITORY)
    private readonly teamMemberRepository: IInvitationTeamMemberRepository,
    @Inject(INVITATION_CANVAS_REPOSITORY)
    private readonly canvasRepository: IInvitationCanvasRepository,
    @Inject(INVITATION_USER_REPOSITORY)
    private readonly userRepository: IInvitationUserRepository,
    private readonly permissionService: PermissionService,
    private readonly eventEmitter: EventEmitter2,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Create an invitation
   */
  async createInvitation(
    createDto: CreateInvitationDto,
    inviterId: string,
  ): Promise<InvitationResponseDto> {
    // Validate invitation type and required fields
    await this.validateInvitation(createDto, inviterId);

    // Check if a pending, non-expired invitation already exists for this email + resource
    const existingInvitation = await this.findExistingInvitation(createDto);
    if (existingInvitation) {
      this.logger.warn(
        `Duplicate invitation blocked: email=${createDto.email} type=${createDto.type} by inviter=${inviterId}`,
      );
      throw new ConflictException('An active invitation already exists for this user');
    }

    // Generate unique token
    const token = crypto.randomBytes(32).toString('hex');

    // Calculate expiration in UTC
    const nowUtc = new Date();
    const expiresAt = new Date(
      Date.UTC(
        nowUtc.getUTCFullYear(),
        nowUtc.getUTCMonth(),
        nowUtc.getUTCDate() + this.INVITATION_EXPIRY_DAYS,
        nowUtc.getUTCHours(),
        nowUtc.getUTCMinutes(),
        nowUtc.getUTCSeconds(),
      ),
    );

    // Determine the role to store
    const role = this.getRole(createDto);

    const invitation = this.invitationRepository.build({
      token,
      email: createDto.email.toLowerCase(),
      role,
      workspaceId: createDto.workspaceId || null,
      teamId: createDto.teamId || null,
      canvasId: createDto.canvasId || null,
      invitedBy: inviterId,
      expiresAt,
    });

    const savedInvitation = await this.invitationRepository.save(invitation);

    this.logger.log(
      `Invitation created for ${createDto.email} to ${createDto.type} by user ${inviterId}`,
    );

    return this.formatInvitationResponse(savedInvitation, inviterId);
  }

  /**
   * Get pending invitations for a user
   */
  async getPendingInvitations(userId: string): Promise<InvitationListResponseDto> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const invitations = await this.invitationRepository.findPendingForEmail(user.email);

    // Filter out expired invitations — use Date.now() for UTC-safe comparison
    const nowMs = Date.now();
    const validInvitations = invitations.filter(inv => nowMs < inv.expiresAt.getTime());

    // Format responses synchronously since we already have all relations loaded
    const items = validInvitations.map(inv => this.formatInvitationResponseSync(inv));

    return {
      items,
      total: items.length,
    };
  }

  /**
   * Accept an invitation
   */
  async acceptInvitation(token: string, userId: string): Promise<AcceptInvitationResponseDto> {
    const invitation = await this.invitationRepository.findOne({
      where: { token },
      relations: ['workspace', 'team', 'canvas'],
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    // Validate invitation
    this.validateInvitationStatus(invitation, userId);

    let resourceId: string;
    let resourceName: string;
    let type: InvitationType;

    // Process based on invitation type
    if (invitation.workspaceId) {
      await this.acceptWorkspaceInvitation(invitation, userId);
      resourceId = invitation.workspaceId;
      resourceName = invitation.workspace?.name || 'Unknown Workspace';
      type = InvitationType.WORKSPACE;
    } else if (invitation.teamId) {
      await this.acceptTeamInvitation(invitation, userId);
      resourceId = invitation.teamId;
      resourceName = invitation.team?.name || 'Unknown Team';
      type = InvitationType.TEAM;
    } else if (invitation.canvasId) {
      await this.acceptCanvasInvitation(invitation, userId);
      resourceId = invitation.canvasId;
      resourceName = invitation.canvas?.name || 'Unknown Canvas';
      type = InvitationType.CANVAS;
    } else {
      throw new BadRequestException('Invalid invitation');
    }

    // Mark invitation as accepted
    invitation.acceptedAt = new Date();
    await this.invitationRepository.save(invitation);

    // #136: Emit event for referral credits
    try {
      await this.eventEmitter.emitAsync(
        InvitationEventType.ACCEPTED,
        new InvitationAcceptedEvent({
          invitationId: invitation.id,
          inviterId: invitation.invitedBy,
          inviteeId: userId,
          resourceType:
            type === InvitationType.WORKSPACE
              ? 'workspace'
              : type === InvitationType.TEAM
                ? 'team'
                : 'canvas',
          resourceId,
          timestamp: new Date(),
        }),
      );
    } catch (emitError) {
      // 크레딧 이벤트 실패는 초대 수락을 막지 않음 — 로깅 후 계속 진행
      this.logger.error(
        `Failed to emit invitation accepted event for invitation ${invitation.id}: ${emitError instanceof Error ? emitError.message : emitError}`,
      );
    }

    this.logger.log(`Invitation ${invitation.id} accepted by user ${userId}`);

    return {
      message: `Successfully joined ${resourceName}`,
      type,
      resourceId,
      resourceName,
      role: invitation.role,
    };
  }

  /**
   * Decline an invitation
   */
  async declineInvitation(token: string, userId: string): Promise<void> {
    const invitation = await this.invitationRepository.findOne({
      where: { token },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    // Validate that this invitation is for the user
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ForbiddenException('This invitation is not for you');
    }

    if (invitation.acceptedAt) {
      throw new BadRequestException('Invitation has already been responded to');
    }

    // Delete the invitation
    await this.invitationRepository.remove(invitation);

    this.logger.log(`Invitation ${invitation.id} declined by user ${userId}`);
  }

  /**
   * Cancel an invitation (inviter only)
   */
  async cancelInvitation(invitationId: string, userId: string): Promise<void> {
    const invitation = await this.invitationRepository.findOne({
      where: { id: invitationId },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    // Check if user is the inviter
    if (invitation.invitedBy !== userId) {
      throw new ForbiddenException('Only the inviter can cancel this invitation');
    }

    if (invitation.acceptedAt) {
      throw new BadRequestException('Cannot cancel an accepted invitation');
    }

    await this.invitationRepository.remove(invitation);

    this.logger.log(`Invitation ${invitationId} cancelled by user ${userId}`);
  }

  // ==================== Helper Methods ====================

  private async validateInvitation(
    createDto: CreateInvitationDto,
    inviterId: string,
  ): Promise<void> {
    const type = createDto.type;

    switch (type) {
      case InvitationType.WORKSPACE:
        if (!createDto.workspaceId) {
          throw new BadRequestException('Workspace ID is required');
        }
        if (!createDto.workspaceRole) {
          throw new BadRequestException('Workspace role is required');
        }
        if (createDto.workspaceRole === WorkspaceMemberRole.OWNER) {
          throw new ForbiddenException('Cannot invite with owner role');
        }
        await this.checkWorkspaceInvitePermission(createDto.workspaceId, inviterId);
        break;

      case InvitationType.TEAM:
        if (!createDto.teamId) {
          throw new BadRequestException('Team ID is required');
        }
        if (!createDto.teamRole) {
          throw new BadRequestException('Team role is required');
        }
        if (createDto.teamRole === TeamMemberRole.OWNER) {
          throw new ForbiddenException('Cannot invite with owner role');
        }
        await this.checkTeamInvitePermission(createDto.teamId, inviterId);
        break;

      case InvitationType.CANVAS:
        if (!createDto.canvasId) {
          throw new BadRequestException('Canvas ID is required');
        }
        if (!createDto.canvasRole) {
          throw new BadRequestException('Canvas role is required');
        }
        if (createDto.canvasRole === CanvasPermissionRole.OWNER) {
          throw new ForbiddenException('Cannot invite with owner role');
        }
        await this.checkCanvasInvitePermission(createDto.canvasId, inviterId);
        break;

      default:
        throw new BadRequestException('Invalid invitation type');
    }
  }

  private async checkWorkspaceInvitePermission(workspaceId: string, userId: string): Promise<void> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
    });

    if (!workspace) {
      throw new NotFoundException(`Workspace with ID "${workspaceId}" not found`);
    }

    const hasPermission = await this.permissionService.checkWorkspacePermission(
      userId,
      workspaceId,
      WorkspaceMemberRole.ADMIN,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to invite to this workspace');
    }
  }

  private async checkTeamInvitePermission(teamId: string, userId: string): Promise<void> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    const hasPermission = await this.permissionService.checkTeamPermission(
      userId,
      teamId,
      TeamMemberRole.ADMIN,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to invite to this team');
    }
  }

  private async checkCanvasInvitePermission(canvasId: string, userId: string): Promise<void> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const hasPermission = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.EDITOR,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to invite to this canvas');
    }
  }

  private async findExistingInvitation(createDto: CreateInvitationDto): Promise<Invitation | null> {
    const where: Record<string, string | null> = {
      email: createDto.email.toLowerCase(),
    };

    if (createDto.workspaceId) {
      where.workspaceId = createDto.workspaceId;
    }
    if (createDto.teamId) {
      where.teamId = createDto.teamId;
    }
    if (createDto.canvasId) {
      where.canvasId = createDto.canvasId;
    }

    const invitation = await this.invitationRepository.findOne({
      where: {
        ...where,
        acceptedAt: IsNull(),
      },
    });

    // Check if not expired — use Date.now() for UTC-safe comparison
    if (invitation && Date.now() < invitation.expiresAt.getTime()) {
      return invitation;
    }

    return null;
  }

  private getRole(createDto: CreateInvitationDto): InvitationRole {
    switch (createDto.type) {
      case InvitationType.WORKSPACE:
        return createDto.workspaceRole!;
      case InvitationType.TEAM:
        return createDto.teamRole!;
      case InvitationType.CANVAS:
        return createDto.canvasRole!;
      default:
        throw new Error(`Unknown invitation type: ${(createDto as { type: string }).type}`);
    }
  }

  private validateInvitationStatus(invitation: Invitation, _userId: string): void {
    if (invitation.acceptedAt) {
      throw new BadRequestException('Invitation has already been accepted');
    }

    // Compare in UTC to avoid timezone-related expiry mismatches
    if (Date.now() > invitation.expiresAt.getTime()) {
      throw new BadRequestException('Invitation has expired');
    }
  }

  /**
   * #662: Wrap member creation in transaction. DB unique constraint on
   * (workspace_id, user_id) is the final guard against duplicates; the
   * pre-check gives a friendly error for the common (non-concurrent) case.
   */
  private async acceptWorkspaceInvitation(invitation: Invitation, userId: string): Promise<void> {
    try {
      await this.dataSource.transaction(async manager => {
        const existingMember = await manager.findOne(WorkspaceMember, {
          where: { workspaceId: invitation.workspaceId!, userId },
        });

        if (existingMember) {
          throw new ConflictException('You are already a member of this workspace');
        }

        const member = manager.create(WorkspaceMember, {
          workspaceId: invitation.workspaceId!,
          userId,
          role: invitation.role as WorkspaceMemberRole,
          invitedBy: invitation.invitedBy,
          joinedAt: new Date(),
        });

        await manager.save(WorkspaceMember, member);
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('You are already a member of this workspace');
      }
      throw error;
    }
  }

  /**
   * #662: Wrap member creation in transaction with unique constraint fallback.
   */
  private async acceptTeamInvitation(invitation: Invitation, userId: string): Promise<void> {
    // Check workspace membership outside transaction (read-only)
    const team = await this.teamRepository.findOne({
      where: { id: invitation.teamId! },
    });

    if (team) {
      const workspaceMember = await this.workspaceMemberRepository.findOne({
        where: { workspaceId: team.workspaceId, userId },
      });

      if (!workspaceMember) {
        throw new ForbiddenException('You must be a workspace member to join this team');
      }
    }

    try {
      await this.dataSource.transaction(async manager => {
        const existingMember = await manager.findOne(TeamMember, {
          where: { teamId: invitation.teamId!, userId },
        });

        if (existingMember) {
          throw new ConflictException('You are already a member of this team');
        }

        const member = manager.create(TeamMember, {
          teamId: invitation.teamId!,
          userId,
          role: invitation.role as TeamMemberRole,
          invitedBy: invitation.invitedBy,
          joinedAt: new Date(),
        });

        await manager.save(TeamMember, member);
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('You are already a member of this team');
      }
      throw error;
    }
  }

  /**
   * #662: Wrap permission creation in transaction with unique constraint fallback.
   */
  private async acceptCanvasInvitation(invitation: Invitation, userId: string): Promise<void> {
    try {
      await this.dataSource.transaction(async manager => {
        const existingPerm = await manager.findOne(CanvasPermission, {
          where: { canvasId: invitation.canvasId!, userId },
        });

        if (existingPerm) {
          throw new ConflictException('You already have access to this canvas');
        }

        const permission = manager.create(CanvasPermission, {
          canvasId: invitation.canvasId!,
          userId,
          role: invitation.role as CanvasPermissionRole,
          grantedBy: invitation.invitedBy,
        });

        await manager.save(CanvasPermission, permission);
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('You already have access to this canvas');
      }
      throw error;
    }
  }

  /**
   * Format invitation response synchronously (when relations are already loaded)
   */
  private formatInvitationResponseSync(invitation: Invitation): InvitationResponseDto {
    // Determine type and target
    let type: InvitationType;
    let target: { type: InvitationType; id: string; name: string } | undefined;

    if (invitation.workspaceId) {
      type = InvitationType.WORKSPACE;
      target = {
        type: InvitationType.WORKSPACE,
        id: invitation.workspaceId,
        name: invitation.workspace?.name || 'Unknown Workspace',
      };
    } else if (invitation.teamId) {
      type = InvitationType.TEAM;
      target = {
        type: InvitationType.TEAM,
        id: invitation.teamId,
        name: invitation.team?.name || 'Unknown Team',
      };
    } else if (invitation.canvasId) {
      type = InvitationType.CANVAS;
      target = {
        type: InvitationType.CANVAS,
        id: invitation.canvasId,
        name: invitation.canvas?.name || 'Unknown Canvas',
      };
    } else {
      type = InvitationType.WORKSPACE;
    }

    // Determine status
    let status: InvitationStatus;
    if (invitation.acceptedAt) {
      status = InvitationStatus.ACCEPTED;
    } else if (Date.now() > invitation.expiresAt.getTime()) {
      status = InvitationStatus.EXPIRED;
    } else {
      status = InvitationStatus.PENDING;
    }

    const inviter = invitation.inviter;

    return {
      id: invitation.id,
      token: invitation.token,
      type,
      status,
      email: invitation.email,
      role: invitation.role,
      message: null,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      respondedAt: invitation.acceptedAt,
      inviter: inviter
        ? {
            id: inviter.id,
            name: inviter.name,
            email: inviter.email,
            avatar: inviter.avatar,
          }
        : {
            id: invitation.invitedBy,
            name: 'Unknown',
            email: '',
            avatar: null,
          },
      target,
    };
  }

  private async formatInvitationResponse(
    invitation: Invitation,
    _userId: string,
  ): Promise<InvitationResponseDto> {
    // Determine type and target
    let type: InvitationType;
    let target: { type: InvitationType; id: string; name: string } | undefined;

    if (invitation.workspaceId) {
      type = InvitationType.WORKSPACE;
      target = {
        type: InvitationType.WORKSPACE,
        id: invitation.workspaceId,
        name: invitation.workspace?.name || 'Unknown Workspace',
      };
    } else if (invitation.teamId) {
      type = InvitationType.TEAM;
      target = {
        type: InvitationType.TEAM,
        id: invitation.teamId,
        name: invitation.team?.name || 'Unknown Team',
      };
    } else if (invitation.canvasId) {
      type = InvitationType.CANVAS;
      target = {
        type: InvitationType.CANVAS,
        id: invitation.canvasId,
        name: invitation.canvas?.name || 'Unknown Canvas',
      };
    } else {
      type = InvitationType.WORKSPACE;
    }

    // Determine status
    let status: InvitationStatus;
    if (invitation.acceptedAt) {
      status = InvitationStatus.ACCEPTED;
    } else if (Date.now() > invitation.expiresAt.getTime()) {
      status = InvitationStatus.EXPIRED;
    } else {
      status = InvitationStatus.PENDING;
    }

    // Get inviter details
    let inviter: User | null = invitation.inviter;
    if (!inviter) {
      inviter = await this.userRepository.findOne({
        where: { id: invitation.invitedBy },
      });
    }

    return {
      id: invitation.id,
      token: invitation.token,
      type,
      status,
      email: invitation.email,
      role: invitation.role,
      message: null,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      respondedAt: invitation.acceptedAt,
      inviter: inviter
        ? {
            id: inviter.id,
            name: inviter.name,
            email: inviter.email,
            avatar: inviter.avatar,
          }
        : {
            id: invitation.invitedBy,
            name: 'Unknown',
            email: '',
            avatar: null,
          },
      target,
    };
  }
}
