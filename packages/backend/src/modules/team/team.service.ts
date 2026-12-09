import {
  Injectable,
  Logger,
  Inject,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BusinessException, ErrorCode, isDuplicateKeyError } from '../../common/errors';
import { PaginationHelper } from '../../common/pagination';
import { PlanLimitService } from '../subscription/plan-limit.service';
import {
  Team,
  TeamMember,
  TeamMemberRole,
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  User,
} from '../../entities';
import { CanvasPermission } from '../../entities/canvas-permission.entity';
import {
  CreateTeamDto,
  UpdateTeamDto,
  AddTeamMemberDto,
  UpdateTeamMemberRoleDto,
  TeamDetailResponseDto,
  TeamListResponseDto,
  TeamMemberResponseDto,
  TeamMemberListResponseDto,
} from './dto';
import {
  TEAM_REPOSITORY,
  TEAM_MEMBER_REPOSITORY,
  TEAM_WORKSPACE_REPOSITORY,
  TEAM_WORKSPACE_MEMBER_REPOSITORY,
  TEAM_USER_REPOSITORY,
  TEAM_CANVAS_PERMISSION_REPOSITORY,
  ITeamRepository,
  ITeamMemberRepository,
  ITeamWorkspaceRepository,
  ITeamWorkspaceMemberRepository,
  ITeamUserRepository,
  ITeamCanvasPermissionRepository,
} from './repositories';

/**
 * Team Service
 *
 * Handles all team-related business logic including CRUD operations
 * and member management.
 */
@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    @Inject(TEAM_REPOSITORY)
    private readonly teamRepository: ITeamRepository,
    @Inject(TEAM_MEMBER_REPOSITORY)
    private readonly teamMemberRepository: ITeamMemberRepository,
    @Inject(TEAM_WORKSPACE_REPOSITORY)
    private readonly workspaceRepository: ITeamWorkspaceRepository,
    @Inject(TEAM_WORKSPACE_MEMBER_REPOSITORY)
    private readonly workspaceMemberRepository: ITeamWorkspaceMemberRepository,
    @Inject(TEAM_USER_REPOSITORY)
    private readonly userRepository: ITeamUserRepository,
    @Inject(TEAM_CANVAS_PERMISSION_REPOSITORY)
    private readonly canvasPermissionRepository: ITeamCanvasPermissionRepository,
    private readonly planLimitService: PlanLimitService,
    private readonly eventEmitter: EventEmitter2,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Create a new team in a workspace
   */
  async createTeam(
    workspaceId: string,
    createDto: CreateTeamDto,
    userId: string,
  ): Promise<TeamDetailResponseDto> {
    // Check workspace access
    await this.checkWorkspaceAdmin(workspaceId, userId);

    const slug = createDto.slug || this.generateSlug(createDto.name);

    // #658: Transaction + DB unique constraint catch for concurrent team creation
    let savedTeamId: string;
    try {
      savedTeamId = await this.dataSource.transaction(async manager => {
        // Pre-check for friendly error message
        const existingTeam = await manager.findOne(Team, {
          where: { workspaceId, name: createDto.name },
        });
        if (existingTeam) {
          throw new ConflictException(
            `Team with name "${createDto.name}" already exists in this workspace`,
          );
        }

        const team = manager.create(Team, {
          workspaceId,
          name: createDto.name,
          slug,
          ...(createDto.description === undefined ? {} : { description: createDto.description }),
        });
        const savedTeam = await manager.save(Team, team);

        const ownerMember = manager.create(TeamMember, {
          teamId: savedTeam.id,
          userId,
          role: TeamMemberRole.OWNER,
          joinedAt: new Date(),
        });
        await manager.save(TeamMember, ownerMember);

        return savedTeam.id;
      });
    } catch (error) {
      // DB unique constraint violation (race condition fallback)
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(
          `Team with name "${createDto.name}" already exists in this workspace`,
        );
      }
      throw error;
    }

    this.logger.log(`Team created: ${savedTeamId} in workspace ${workspaceId} by user ${userId}`);

    return this.getTeamById(savedTeamId, userId);
  }

  /**
   * Get teams in a workspace
   */
  async getTeams(
    workspaceId: string,
    userId: string,
    page: number = 1,
    limit: number = 50,
  ): Promise<TeamListResponseDto> {
    // Check workspace access
    await this.checkWorkspaceAccess(workspaceId, userId);

    // #977: Add pagination to prevent unbounded result sets
    const { offset: skip } = PaginationHelper.normalizeParams({ page, limit });

    const [teams, total] = await this.teamRepository.findAndCount({
      where: { workspaceId },
      order: { createdAt: 'ASC' },
      skip,
      take: limit,
    });

    if (teams.length === 0) {
      return { items: [], total: 0, page, limit, totalPages: 0 };
    }

    const teamIds = teams.map(t => t.id);

    // Batch query for member counts to avoid N+1
    const memberCounts = await this.teamMemberRepository.getMemberCountsForTeams(teamIds);

    const memberCountMap = new Map(memberCounts.map(m => [m.teamId, parseInt(m.count, 10)]));

    const items = teams.map(team => ({
      id: team.id,
      workspaceId: team.workspaceId,
      name: team.name,
      description: team.description,
      iconUrl: null, // PHASE3: iconUrl field migration needed (Team entity)
      color: null, // PHASE3: color field migration needed (Team entity)
      memberCount: memberCountMap.get(team.id) ?? 0,
      createdAt: team.createdAt,
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get team by ID
   */
  async getTeamById(teamId: string, userId: string): Promise<TeamDetailResponseDto> {
    // #977: Single QueryBuilder query instead of 3 separate queries (N+1 fix)
    const result = await this.teamRepository.findWithOwnerAndCount(teamId);

    if (!result) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    const { team, ownerUser, memberCount } = result;

    // Check workspace access
    await this.checkWorkspaceAccess(team.workspaceId, userId);

    return {
      id: team.id,
      workspaceId: team.workspaceId,
      name: team.name,
      description: team.description,
      iconUrl: null, // PHASE3: iconUrl field migration needed (Team entity)
      color: null, // PHASE3: color field migration needed (Team entity)
      owner: ownerUser
        ? {
            id: ownerUser.id,
            name: ownerUser.name,
            email: ownerUser.email,
            avatar: ownerUser.avatar,
          }
        : { id: null, name: 'Unknown', email: '', avatar: null },
      memberCount,
      createdAt: team.createdAt,
      updatedAt: team.updatedAt,
    };
  }

  /**
   * Update team
   */
  async updateTeam(
    teamId: string,
    updateDto: UpdateTeamDto,
    userId: string,
  ): Promise<TeamDetailResponseDto> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    // Check if user is team admin or owner
    await this.checkTeamAdmin(teamId, userId);

    // Update team
    Object.assign(team, updateDto);
    await this.teamRepository.save(team);

    this.logger.log(`Team updated: ${teamId} by user ${userId}`);

    return this.getTeamById(teamId, userId);
  }

  /**
   * Delete team
   */
  async deleteTeam(teamId: string, userId: string): Promise<void> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    // Check if user is team owner or workspace admin
    const isTeamOwner = await this.isTeamOwner(teamId, userId);
    const isWorkspaceAdmin = await this.isWorkspaceAdmin(team.workspaceId, userId);

    if (!isTeamOwner && !isWorkspaceAdmin) {
      throw new ForbiddenException('Only team owner or workspace admin can delete the team');
    }

    await this.teamRepository.remove(team);

    this.logger.log(`Team deleted: ${teamId} by user ${userId}`);
  }

  /**
   * Get team members
   */
  async getMembers(
    teamId: string,
    userId: string,
    page: number = 1,
    limit: number = 50,
  ): Promise<TeamMemberListResponseDto> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    // Check workspace access
    await this.checkWorkspaceAccess(team.workspaceId, userId);

    // #977: Add pagination to prevent unbounded result sets
    const { offset: skip } = PaginationHelper.normalizeParams({ page, limit });

    const [members, total] = await this.teamMemberRepository.findAndCount({
      where: { teamId },
      relations: ['user'],
      order: { joinedAt: 'ASC' },
      skip,
      take: limit,
    });

    const items = members.map(member => ({
      id: member.id,
      teamId: member.teamId,
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      invitedBy: member.invitedBy,
      user: {
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
        avatar: member.user.avatar,
      },
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Add member to team
   *
   * #660: Transaction with SELECT FOR UPDATE on team row serializes
   * concurrent addMember calls so the member-count check and insert are
   * atomic. DB unique constraint on (team_id, user_id) is the final guard.
   */
  async addMember(
    teamId: string,
    addMemberDto: AddTeamMemberDto,
    inviterId: string,
  ): Promise<TeamMemberResponseDto> {
    // Cannot add owner role via this method
    if (addMemberDto.role === TeamMemberRole.OWNER) {
      throw new ForbiddenException('Cannot add a member with owner role');
    }

    // Check if inviter has permission to add members
    await this.checkTeamAdmin(teamId, inviterId);

    // Resolve target user outside transaction (read-only)
    let targetUserId = addMemberDto.userId;
    if (!targetUserId && addMemberDto.email) {
      const user = await this.userRepository.findOne({
        where: { email: addMemberDto.email },
      });
      if (!user) {
        throw new NotFoundException(`User with email "${addMemberDto.email}" not found`);
      }
      targetUserId = user.id;
    }
    if (!targetUserId) {
      throw new NotFoundException('User ID or email is required');
    }

    let savedMember: TeamMember;
    try {
      savedMember = await this.dataSource.transaction(async manager => {
        // SELECT FOR UPDATE on team row to serialize concurrent addMember calls
        const team = await manager
          .getRepository(Team)
          .createQueryBuilder('team')
          .setLock('pessimistic_write')
          .where('team.id = :teamId', { teamId })
          .getOne();

        if (!team) {
          throw new NotFoundException(`Team with ID "${teamId}" not found`);
        }

        // Plan limit: check maxTeamMembers (based on workspace owner's plan)
        const workspace = await manager.findOne(Workspace, {
          where: { id: team.workspaceId },
          select: ['id', 'ownerId'],
        });
        if (!workspace) {
          throw new NotFoundException(`Workspace with ID "${team.workspaceId}" not found`);
        }
        const features = await this.planLimitService.getFeatures(workspace.ownerId);
        if (features.maxTeamMembers !== -1) {
          const currentCount = await manager.count(TeamMember, { where: { teamId } });
          if (currentCount >= features.maxTeamMembers) {
            throw new BusinessException(
              ErrorCode.PLAN_TEAM_MEMBER_LIMIT,
              `팀 멤버 한도(${features.maxTeamMembers}명)를 초과했습니다. Pro로 업그레이드하세요.`,
              403,
              { limit: features.maxTeamMembers, current: currentCount },
            );
          }
        }

        // Check workspace membership
        const workspaceMember = await manager.findOne(WorkspaceMember, {
          where: { workspaceId: team.workspaceId, userId: targetUserId },
        });
        if (!workspaceMember) {
          throw new ForbiddenException('User must be a workspace member to join a team');
        }

        // Check for existing member
        const existingMember = await manager.findOne(TeamMember, {
          where: { teamId, userId: targetUserId },
        });
        if (existingMember) {
          throw new ConflictException('User is already a member of this team');
        }

        const member = manager.create(TeamMember, {
          teamId,
          userId: targetUserId,
          role: addMemberDto.role,
          invitedBy: inviterId,
          joinedAt: new Date(),
        });

        return manager.save(TeamMember, member);
      });
    } catch (error) {
      // DB unique constraint violation (race condition fallback)
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('User is already a member of this team');
      }
      throw error;
    }

    const user = await this.userRepository.findOne({
      where: { id: targetUserId },
    });

    this.logger.log(
      `Member added to team ${teamId}: ${targetUserId} with role ${addMemberDto.role}`,
    );

    return {
      id: savedMember.id,
      teamId: savedMember.teamId,
      userId: savedMember.userId,
      role: savedMember.role,
      joinedAt: savedMember.joinedAt,
      invitedBy: savedMember.invitedBy,
      user: {
        id: user!.id,
        name: user!.name,
        email: user!.email,
        avatar: user!.avatar,
      },
    };
  }

  /**
   * Update member role
   */
  async updateMemberRole(
    teamId: string,
    memberId: string,
    updateDto: UpdateTeamMemberRoleDto,
    updaterId: string,
  ): Promise<TeamMemberResponseDto> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    // Check if updater has permission
    await this.checkTeamAdmin(teamId, updaterId);

    const member = await this.teamMemberRepository.findOne({
      where: { teamId, userId: memberId },
      relations: ['user'],
    });

    if (!member) {
      throw new NotFoundException('Member not found in this team');
    }

    // Cannot change owner role
    if (member.role === TeamMemberRole.OWNER) {
      throw new ForbiddenException('Cannot change the role of the team owner');
    }

    // Cannot set owner role
    if (updateDto.role === TeamMemberRole.OWNER) {
      throw new ForbiddenException('Cannot set owner role via this method');
    }

    // Only owner can make admin
    if (updateDto.role === TeamMemberRole.ADMIN) {
      const isOwner = await this.isTeamOwner(teamId, updaterId);
      if (!isOwner) {
        throw new ForbiddenException('Only the team owner can promote members to admin');
      }
    }

    member.role = updateDto.role;
    const savedMember = await this.teamMemberRepository.save(member);

    this.logger.log(`Member role updated in team ${teamId}: ${memberId} to ${updateDto.role}`);

    return {
      id: savedMember.id,
      teamId: savedMember.teamId,
      userId: savedMember.userId,
      role: savedMember.role,
      joinedAt: savedMember.joinedAt,
      invitedBy: savedMember.invitedBy,
      user: {
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
        avatar: member.user.avatar,
      },
    };
  }

  /**
   * Remove member from team
   */
  async removeMember(teamId: string, memberId: string, removerId: string): Promise<void> {
    const team = await this.teamRepository.findOne({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    const isSelfRemoval = removerId === memberId;

    if (!isSelfRemoval) {
      await this.checkTeamAdmin(teamId, removerId);
    }

    const member = await this.teamMemberRepository.findOne({
      where: { teamId, userId: memberId },
    });

    if (!member) {
      throw new NotFoundException('Member not found in this team');
    }

    // Cannot remove owner
    if (member.role === TeamMemberRole.OWNER) {
      throw new ForbiddenException('Cannot remove the team owner');
    }

    // Only owner can remove admin
    if (member.role === TeamMemberRole.ADMIN && !isSelfRemoval) {
      const isOwner = await this.isTeamOwner(teamId, removerId);
      if (!isOwner) {
        throw new ForbiddenException('Only the team owner can remove admins');
      }
    }

    await this.teamMemberRepository.remove(member);

    // BUG #2/#8: Post-removal cleanup — find all canvases this team has permissions on,
    // delete the member's individual canvas_permissions for those canvases,
    // and emit revocation events so the gateway kicks active WS sessions.
    const teamCanvasPerms = await this.canvasPermissionRepository.findCanvasIdsByTeam(teamId);
    const teamCanvasIds = [...new Set(teamCanvasPerms.map(p => p.canvasId))];

    if (teamCanvasIds.length > 0) {
      // BUG #8: Delete orphaned individual permissions for this user on team canvases
      await this.canvasPermissionRepository.deleteUserPermissionsOnCanvases(memberId, teamCanvasIds);

      // BUG #2: Kick active WS sessions — reuse canvas.permission.revoked handler
      for (const canvasId of teamCanvasIds) {
        this.eventEmitter.emit('canvas.permission.revoked', { canvasId, userId: memberId });
      }
    }

    this.logger.log(`Member removed from team ${teamId}: ${memberId}`);
  }

  // ==================== Helper Methods ====================

  /**
   * Verify the user is a member (or owner) of the workspace.
   * Returns the WorkspaceMember record, or null if the user is the workspace owner
   * (owners bypass the membership table).
   * Throws NotFoundException if workspace doesn't exist, ForbiddenException if not a member.
   */
  private async checkWorkspaceAccess(
    workspaceId: string,
    userId: string,
  ): Promise<{ member: import('../../entities/workspace-member.entity').WorkspaceMember | null }> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
    });

    if (!workspace) {
      throw new NotFoundException(`Workspace with ID "${workspaceId}" not found`);
    }

    if (workspace.ownerId === userId) {
      return { member: null };
    }

    const member = await this.workspaceMemberRepository.findOne({
      where: { workspaceId, userId },
    });

    if (!member) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    return { member };
  }

  private async checkWorkspaceAdmin(workspaceId: string, userId: string): Promise<void> {
    const { member } = await this.checkWorkspaceAccess(workspaceId, userId);

    // member is null only when the caller is the workspace owner — owners have full access
    if (
      member &&
      member.role !== WorkspaceMemberRole.OWNER &&
      member.role !== WorkspaceMemberRole.ADMIN
    ) {
      throw new ForbiddenException('You must be a workspace admin to perform this action');
    }
  }

  private async checkTeamAdmin(teamId: string, userId: string): Promise<void> {
    const member = await this.teamMemberRepository.findOne({
      where: { teamId, userId },
    });

    if (!member) {
      throw new ForbiddenException('You are not a member of this team');
    }

    if (member.role !== TeamMemberRole.OWNER && member.role !== TeamMemberRole.ADMIN) {
      throw new ForbiddenException('You must be a team admin to perform this action');
    }
  }

  private async isTeamOwner(teamId: string, userId: string): Promise<boolean> {
    const member = await this.teamMemberRepository.findOne({
      where: { teamId, userId, role: TeamMemberRole.OWNER },
    });

    return !!member;
  }

  private async isWorkspaceAdmin(workspaceId: string, userId: string): Promise<boolean> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
    });

    if (workspace?.ownerId === userId) {
      return true;
    }

    const member = await this.workspaceMemberRepository.findOne({
      where: { workspaceId, userId },
    });

    return member?.role === WorkspaceMemberRole.OWNER || member?.role === WorkspaceMemberRole.ADMIN;
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 100);
  }
}
