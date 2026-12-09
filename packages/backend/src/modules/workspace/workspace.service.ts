import { Injectable, Logger, Inject } from '@nestjs/common';
import { BusinessException, ErrorCode, isDuplicateKeyError } from '../../common/errors';
import { ITransactionManager, TRANSACTION_MANAGER } from '../../common/database';
import { PlanLimitService } from '../subscription/plan-limit.service';
import {
  Workspace,
  WorkspaceMember,
  WorkspaceMemberRole,
  User,
  Team,
} from '../../entities';
import {
  CreateWorkspaceDto,
  UpdateWorkspaceDto,
  AddWorkspaceMemberDto,
  UpdateWorkspaceMemberRoleDto,
  WorkspaceQueryDto,
  WorkspaceListItemDto,
  WorkspaceDetailResponseDto,
  WorkspaceListResponseDto,
  WorkspaceMemberResponseDto,
} from './dto';
import { CacheService } from '../../common/cache';
import { CacheKey, CACHE_TTL, CACHE_NAMESPACES } from '../../common/config/cache.config';
import { IBaseRepository } from '../../common/database';
import {
  IWorkspaceRepository,
  WORKSPACE_REPOSITORY,
  IWorkspaceMemberRepository,
  WORKSPACE_MEMBER_REPOSITORY,
  IWorkspaceCanvasRepository,
  WORKSPACE_CANVAS_REPOSITORY,
  WORKSPACE_USER_REPOSITORY,
  WORKSPACE_TEAM_REPOSITORY,
} from './repositories';

/**
 * Workspace Service
 *
 * Handles all workspace-related business logic including CRUD operations
 * and member management.
 */
@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  constructor(
    @Inject(WORKSPACE_REPOSITORY)
    private readonly workspaceRepository: IWorkspaceRepository,
    @Inject(WORKSPACE_MEMBER_REPOSITORY)
    private readonly memberRepository: IWorkspaceMemberRepository,
    @Inject(WORKSPACE_CANVAS_REPOSITORY)
    private readonly canvasRepository: IWorkspaceCanvasRepository,
    @Inject(WORKSPACE_USER_REPOSITORY)
    private readonly userRepository: IBaseRepository<User>,
    @Inject(WORKSPACE_TEAM_REPOSITORY)
    private readonly teamRepository: IBaseRepository<Team>,
    private readonly cacheService: CacheService,
    private readonly planLimitService: PlanLimitService,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: ITransactionManager,
  ) {}

  /**
   * Create a new workspace
   *
   * #670: Transaction with SELECT FOR UPDATE on the user row serializes
   * concurrent createWorkspace calls for the same user, making the
   * workspace-count check and insert atomic. The slug unique constraint
   * in the DB is the final guard against duplicate slugs.
   */
  async createWorkspace(
    createDto: CreateWorkspaceDto,
    userId: string,
  ): Promise<WorkspaceDetailResponseDto> {
    const slug = createDto.slug || this.generateSlug(createDto.name);

    let savedWorkspaceId: string;
    try {
      savedWorkspaceId = await this.txManager.run(async tx => {
        // Advisory lock on userId to serialize workspace creation per user
        // (replaces SELECT FOR UPDATE on user row — avoids join/aggregate PG rejection)
        await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

        // Plan limit: check maxWorkspaces (now serialized)
        const features = await this.planLimitService.getFeatures(userId);
        if (features.maxWorkspaces !== -1) {
          const currentCount = await tx.getRepository(Workspace).count({ ownerId: userId });
          if (currentCount >= features.maxWorkspaces) {
            throw new BusinessException(
              ErrorCode.PLAN_WORKSPACE_LIMIT,
              `워크스페이스 한도(${features.maxWorkspaces}개)를 초과했습니다. Pro로 업그레이드하세요.`,
              403,
              { limit: features.maxWorkspaces, current: currentCount },
            );
          }
        }

        // Check slug uniqueness
        const existingWorkspace = await tx.getRepository(Workspace).findOne({ where: { slug } });
        if (existingWorkspace) {
          throw new BusinessException(
            ErrorCode.WORKSPACE_CONFLICT,
            `Workspace with slug "${slug}" already exists`,
            409,
          );
        }

        const savedWorkspace = await tx.getRepository(Workspace).create({
          name: createDto.name,
          slug,
          ...(createDto.description === undefined ? {} : { description: createDto.description }),
          ...(createDto.iconUrl === undefined ? {} : { iconUrl: createDto.iconUrl }),
          ...(createDto.logoUrl === undefined ? {} : { logoUrl: createDto.logoUrl }),
          settings: createDto.settings || {},
          ownerId: userId,
        });

        // Add owner as a member with OWNER role
        await tx.getRepository(WorkspaceMember).create({
          workspaceId: savedWorkspace.id,
          userId,
          role: WorkspaceMemberRole.OWNER,
          joinedAt: new Date(),
        });

        return savedWorkspace.id;
      });
    } catch (error) {
      // DB unique constraint on slug (race condition fallback)
      if (isDuplicateKeyError(error)) {
        throw new BusinessException(
          ErrorCode.WORKSPACE_CONFLICT,
          `Workspace with slug "${slug}" already exists`,
          409,
        );
      }
      throw error;
    }

    this.logger.log(`Workspace created: ${savedWorkspaceId} by user ${userId}`);

    return this.getWorkspaceById(savedWorkspaceId, userId);
  }

  /**
   * Get or create default workspace for a user (idempotent)
   */
  async getOrCreateDefaultWorkspace(userId: string): Promise<WorkspaceDetailResponseDto> {
    const existing = await this.workspaceRepository.findOneBy({
      ownerId: userId,
      isDefault: true,
    });
    if (existing) {
      return this.getWorkspaceById(existing.id, userId);
    }

    // Transaction + advisory lock to prevent duplicate default workspace creation
    let savedId: string;
    try {
      savedId = await this.txManager.run(async tx => {
        const workspaceRepo = tx.getRepository(Workspace);
        const workspaceMemberRepo = tx.getRepository(WorkspaceMember);
        // Advisory lock on userId to serialize concurrent getOrCreateDefaultWorkspace calls
        await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

        // Re-check after lock
        const existingInTx = await workspaceRepo.findOne({
          where: { ownerId: userId, isDefault: true },
        });
        if (existingInTx) return existingInTx.id;

        const user = await tx.getRepository(User).findOneBy({ id: userId });
        if (!user) {
          throw new BusinessException(ErrorCode.USER_NOT_FOUND, `User not found: ${userId}`, 404);
        }

        const slug = this.generateSlug(user.name + ' workspace') + '-' + userId.substring(0, 8);
        const saved = await workspaceRepo.create({
          name: `${user.name}'s Workspace`,
          slug,
          ownerId: userId,
          isDefault: true,
          settings: { features: { publicSharing: true, aiGeneration: true, collaboration: true } },
        });

        const existingMember = await workspaceMemberRepo.findOneBy({
          workspaceId: saved.id,
          userId,
        });
        if (!existingMember) {
          await workspaceMemberRepo.create({
            workspaceId: saved.id,
            userId,
            role: WorkspaceMemberRole.OWNER,
            joinedAt: new Date(),
          });
        }

        return saved.id;
      });
    } catch (error) {
      // UNIQUE constraint on (ownerId, isDefault) — another request won the race
      if (isDuplicateKeyError(error)) {
        const fallback = await this.workspaceRepository.findOneBy({
          ownerId: userId,
          isDefault: true,
        });
        if (fallback) return this.getWorkspaceById(fallback.id, userId);
      }
      throw error;
    }

    await this.invalidateWorkspaceCache(savedId, userId);
    return this.getWorkspaceById(savedId, userId);
  }

  /**
   * Get workspace by ID (with caching)
   */
  async getWorkspaceById(workspaceId: string, userId: string): Promise<WorkspaceDetailResponseDto> {
    const cacheKey = CacheKey.workspace.byId(workspaceId);
    const ttl = CACHE_TTL[CACHE_NAMESPACES.WORKSPACE];

    const workspace = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const ws = await this.workspaceRepository.findOne({
          where: { id: workspaceId },
          relations: ['owner'],
        });

        if (!ws) {
          throw new BusinessException(
            ErrorCode.WORKSPACE_NOT_FOUND,
            `Workspace "${workspaceId}" not found`,
            404,
          );
        }

        return ws;
      },
      ttl,
    );

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Check access
    const hasAccess = await this.userHasAccess(userId, workspaceId);
    if (!hasAccess) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have access to this workspace',
        403,
      );
    }

    // Get counts (cached separately)
    const statsCacheKey = CacheKey.workspace.stats(workspaceId);
    const statsTtl = CACHE_TTL[CACHE_NAMESPACES.WORKSPACE_STATS];

    // #285: Wrap stats fetch in try-catch so cache errors do not break the response.
    // On error, fall back to zero counts rather than surfacing a 500.
    let stats: { memberCount: number; teamCount: number; canvasCount: number } | null = null;
    try {
      stats = await this.cacheService.getOrSet(
        statsCacheKey,
        async () => {
          const [memberCount, teamCount, canvasCount] = await Promise.all([
            this.memberRepository.count({ workspaceId }),
            this.teamRepository.count({ workspaceId }),
            this.canvasRepository.countByWorkspace(workspaceId),
          ]);
          return { memberCount, teamCount, canvasCount };
        },
        statsTtl,
      );
    } catch (err: unknown) {
      this.logger.error(
        `Failed to fetch workspace stats for ${workspaceId}: ${err instanceof Error ? err.message : err}`,
      );
    }

    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      description: workspace.description,
      iconUrl: workspace.iconUrl,
      logoUrl: workspace.logoUrl,
      settings: workspace.settings,
      isDefault: workspace.isDefault,
      owner: {
        id: workspace.owner.id,
        name: workspace.owner.name,
        email: workspace.owner.email,
        avatar: workspace.owner.avatar,
      },
      memberCount: stats?.memberCount ?? 0,
      teamCount: stats?.teamCount ?? 0,
      canvasCount: stats?.canvasCount ?? 0,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    };
  }

  /**
   * Get all workspaces for a user (with caching)
   */
  async getWorkspaces(userId: string, query: WorkspaceQueryDto): Promise<WorkspaceListResponseDto> {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc', search } = query;

    // Cache key includes query parameters for unique cache entries
    const cacheKey =
      CacheKey.user.workspaces(userId) +
      `:${page}:${limit}:${sortBy}:${sortOrder}:${search || 'all'}`;
    const ttl = CACHE_TTL[CACHE_NAMESPACES.WORKSPACE];

    return this.cacheService.getOrSet(
      cacheKey,
      async () => this.fetchWorkspaces(userId, query),
      ttl,
    );
  }

  /**
   * Internal method to fetch workspaces (for caching)
   */
  private async fetchWorkspaces(
    userId: string,
    query: WorkspaceQueryDto,
  ): Promise<WorkspaceListResponseDto> {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc', search } = query;

    const [workspaces, total] = await this.workspaceRepository.findUserWorkspacesWithCount({
      userId,
      page,
      limit,
      sortBy,
      sortOrder,
      search,
    });

    if (workspaces.length === 0) {
      return { items: [], total: 0, page, limit };
    }

    const workspaceIds = workspaces.map(w => w.id);

    // Batch query for member counts
    const memberCounts = await this.memberRepository.findMemberCountsByWorkspaces(workspaceIds);
    const memberCountMap = new Map(memberCounts.map(m => [m.workspaceId, parseInt(m.count, 10)]));

    // Batch query for canvas counts
    const canvasCounts =
      await this.canvasRepository.findCanvasCountsByWorkspaces(workspaceIds);
    const canvasCountMap = new Map(canvasCounts.map(c => [c.workspaceId, parseInt(c.count, 10)]));

    // Batch query for user roles (get all memberships for this user in these workspaces)
    const userMemberships = await this.memberRepository.findAll({
      where: { userId, workspaceId: undefined as never },
      select: { workspaceId: true, role: true },
    });

    const userRoleMap = new Map(userMemberships.map(m => [m.workspaceId, m.role]));

    // Build response items
    const items: WorkspaceListItemDto[] = workspaces.map(workspace => {
      let role: WorkspaceMemberRole;
      if (workspace.ownerId === userId) {
        role = WorkspaceMemberRole.OWNER;
      } else {
        role = userRoleMap.get(workspace.id) ?? WorkspaceMemberRole.GUEST;
      }

      return {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        iconUrl: workspace.iconUrl,
        role,
        memberCount: memberCountMap.get(workspace.id) ?? 0,
        canvasCount: canvasCountMap.get(workspace.id) ?? 0,
        createdAt: workspace.createdAt,
      };
    });

    return {
      items,
      total,
      page,
      limit,
    };
  }

  /**
   * Update workspace
   */
  async updateWorkspace(
    workspaceId: string,
    updateDto: UpdateWorkspaceDto,
    userId: string,
  ): Promise<WorkspaceDetailResponseDto> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Check if user is owner or admin
    const role = await this.getUserRole(userId, workspaceId, workspace.ownerId);
    if (role !== WorkspaceMemberRole.OWNER && role !== WorkspaceMemberRole.ADMIN) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have permission to update this workspace',
        403,
      );
    }

    // #525: slug 업데이트 시 race condition 방지
    // findOne → save 사이 윈도우를 없애기 위해 트랜잭션 내에서 처리하고
    // DB UNIQUE constraint 위반 시 ConflictException을 반환한다.
    try {
      await this.txManager.run(async tx => {
        // Check slug uniqueness if changed (non-atomic pre-check for friendly error message)
        if (updateDto.slug && updateDto.slug !== workspace.slug) {
          const existingWorkspace = await tx.getRepository(Workspace).findOne({
            where: { slug: updateDto.slug },
          });
          if (existingWorkspace) {
            throw new BusinessException(
              ErrorCode.WORKSPACE_CONFLICT,
              `Workspace with slug "${updateDto.slug}" already exists`,
              409,
            );
          }
        }

        // Build update fields
        const updateFields: Record<string, unknown> = { ...updateDto };
        if (updateDto.settings) {
          updateFields['settings'] = { ...workspace.settings, ...updateDto.settings };
        }

        await tx.getRepository(Workspace).update(workspaceId, updateFields);
      });
    } catch (error) {
      // DB-level UNIQUE constraint violation (race condition fallback)
      if (isDuplicateKeyError(error)) {
        throw new BusinessException(
          ErrorCode.WORKSPACE_CONFLICT,
          `Workspace with slug "${updateDto.slug}" already exists`,
          409,
        );
      }
      throw error;
    }

    this.logger.log(`Workspace updated: ${workspaceId} by user ${userId}`);

    // Invalidate cache
    await this.invalidateWorkspaceCache(workspaceId, userId);

    return this.getWorkspaceById(workspaceId, userId);
  }

  /**
   * Delete workspace (soft delete)
   */
  async deleteWorkspace(workspaceId: string, userId: string): Promise<void> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Only owner can delete
    if (workspace.ownerId !== userId) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Only the workspace owner can delete it',
        403,
      );
    }

    // Prevent deletion of default workspace
    if (workspace.isDefault) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_DEFAULT_DELETE,
        'Cannot delete the default workspace',
        403,
      );
    }

    await this.workspaceRepository.softDelete(workspaceId);

    this.logger.log(`Workspace deleted: ${workspaceId} by user ${userId}`);
  }

  /**
   * Get workspace members (with caching)
   */
  async getMembers(workspaceId: string, userId: string): Promise<WorkspaceMemberResponseDto[]> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    const hasAccess = await this.userHasAccess(userId, workspaceId);
    if (!hasAccess) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have access to this workspace',
        403,
      );
    }

    const cacheKey = CacheKey.workspace.members(workspaceId);
    const ttl = CACHE_TTL[CACHE_NAMESPACES.WORKSPACE];

    return this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const members = await this.memberRepository.findMembersWithUser(workspaceId);

        return members.map(member => ({
          id: member.id,
          workspaceId: member.workspaceId,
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
      },
      ttl,
    );
  }

  /**
   * Add member to workspace
   */
  async addMember(
    workspaceId: string,
    addMemberDto: AddWorkspaceMemberDto,
    inviterId: string,
  ): Promise<WorkspaceMemberResponseDto> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Check if inviter has permission to add members
    const inviterRole = await this.getUserRole(inviterId, workspaceId, workspace.ownerId);
    if (inviterRole !== WorkspaceMemberRole.OWNER && inviterRole !== WorkspaceMemberRole.ADMIN) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have permission to add members',
        403,
      );
    }

    let targetUserId = addMemberDto.userId;

    // If email is provided, find user by email
    if (!targetUserId && addMemberDto.email) {
      const user = await this.userRepository.findOneBy({ email: addMemberDto.email });
      if (!user) {
        throw new BusinessException(
          ErrorCode.USER_NOT_FOUND,
          `User with email "${addMemberDto.email}" not found`,
          404,
        );
      }
      targetUserId = user.id;
    }

    if (!targetUserId) {
      throw new BusinessException(ErrorCode.VALIDATION_ERROR, 'User ID or email is required', 400);
    }

    // Cannot add owner role via this method
    if (addMemberDto.role === WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Cannot add a member with owner role',
        403,
      );
    }

    // #524: 멤버 중복 생성 방지 — findOne → save 사이 race condition을
    // try-catch로 DB UNIQUE constraint 위반을 처리한다.
    let savedMember: WorkspaceMember;
    try {
      // Pre-check for friendly error (non-atomic, but DB constraint is the final guard)
      const existingMember = await this.memberRepository.findOneBy({
        workspaceId,
        userId: targetUserId,
      });
      if (existingMember) {
        throw new BusinessException(
          ErrorCode.WORKSPACE_MEMBER_ALREADY_EXISTS,
          'User is already a member of this workspace',
          409,
        );
      }

      savedMember = await this.memberRepository.create({
        workspaceId,
        userId: targetUserId,
        role: addMemberDto.role,
        invitedBy: inviterId,
        joinedAt: new Date(),
      });
    } catch (error) {
      // DB-level UNIQUE constraint violation (race condition fallback)
      if (isDuplicateKeyError(error)) {
        throw new BusinessException(
          ErrorCode.WORKSPACE_MEMBER_ALREADY_EXISTS,
          'User is already a member of this workspace',
          409,
        );
      }
      throw error;
    }

    const user = await this.userRepository.findOneBy({ id: targetUserId });

    this.logger.log(
      `Member added to workspace ${workspaceId}: ${targetUserId} with role ${addMemberDto.role}`,
    );

    // Invalidate cache
    await this.invalidateWorkspaceCache(workspaceId, targetUserId);
    await this.invalidateWorkspaceCache(workspaceId, inviterId);

    return {
      id: savedMember.id,
      workspaceId: savedMember.workspaceId,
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
    workspaceId: string,
    memberId: string,
    updateDto: UpdateWorkspaceMemberRoleDto,
    updaterId: string,
  ): Promise<WorkspaceMemberResponseDto> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Check if updater has permission
    const updaterRole = await this.getUserRole(updaterId, workspaceId, workspace.ownerId);
    if (updaterRole !== WorkspaceMemberRole.OWNER && updaterRole !== WorkspaceMemberRole.ADMIN) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have permission to update member roles',
        403,
      );
    }

    const member = await this.memberRepository.findOne({
      where: { workspaceId, userId: memberId },
      relations: ['user'],
    });

    if (!member) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_MEMBER_NOT_FOUND,
        'Member not found in this workspace',
        404,
      );
    }

    // Cannot change owner role
    if (member.role === WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Cannot change the role of the workspace owner',
        403,
      );
    }

    // Cannot set owner role
    if (updateDto.role === WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Cannot set owner role via this method',
        403,
      );
    }

    // Admin cannot make another admin if not owner
    if (updateDto.role === WorkspaceMemberRole.ADMIN && updaterRole !== WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Only the owner can promote members to admin',
        403,
      );
    }

    const savedMember = await this.memberRepository.update(member.id, { role: updateDto.role });

    this.logger.log(
      `Member role updated in workspace ${workspaceId}: ${memberId} to ${updateDto.role}`,
    );

    return {
      id: savedMember.id,
      workspaceId: savedMember.workspaceId,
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
   * Remove member from workspace
   */
  async removeMember(workspaceId: string, memberId: string, removerId: string): Promise<void> {
    const workspace = await this.workspaceRepository.findOneBy({ id: workspaceId });

    if (!workspace) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_NOT_FOUND,
        `Workspace "${workspaceId}" not found`,
        404,
      );
    }

    // Check if remover has permission or is removing themselves
    const removerRole = await this.getUserRole(removerId, workspaceId, workspace.ownerId);
    const isSelfRemoval = removerId === memberId;

    if (
      !isSelfRemoval &&
      removerRole !== WorkspaceMemberRole.OWNER &&
      removerRole !== WorkspaceMemberRole.ADMIN
    ) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_ACCESS_DENIED,
        'You do not have permission to remove members',
        403,
      );
    }

    const member = await this.memberRepository.findOneBy({ workspaceId, userId: memberId });

    if (!member) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_MEMBER_NOT_FOUND,
        'Member not found in this workspace',
        404,
      );
    }

    // Cannot remove owner
    if (member.role === WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Cannot remove the workspace owner',
        403,
      );
    }

    // Admin cannot remove another admin
    if (member.role === WorkspaceMemberRole.ADMIN && removerRole !== WorkspaceMemberRole.OWNER) {
      throw new BusinessException(
        ErrorCode.WORKSPACE_OWNER_REQUIRED,
        'Only the owner can remove admins',
        403,
      );
    }

    await this.memberRepository.delete(member.id);

    this.logger.log(`Member removed from workspace ${workspaceId}: ${memberId}`);
  }

  /**
   * Check if user has access to workspace
   */
  private async userHasAccess(userId: string, workspaceId: string): Promise<boolean> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
      select: { id: true, ownerId: true },
    });

    if (!workspace) {
      return false;
    }

    if (workspace.ownerId === userId) {
      return true;
    }

    return this.memberRepository.exists({ workspaceId, userId });
  }

  /**
   * Get user's role in workspace
   */
  private async getUserRole(
    userId: string,
    workspaceId: string,
    ownerId: string,
  ): Promise<WorkspaceMemberRole> {
    if (userId === ownerId) {
      return WorkspaceMemberRole.OWNER;
    }

    const member = await this.memberRepository.findOneBy({ workspaceId, userId });

    return member?.role ?? WorkspaceMemberRole.GUEST;
  }

  /**
   * Generate URL-friendly slug from name
   */
  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 100);
  }

  /**
   * Invalidate workspace-related cache
   */
  private async invalidateWorkspaceCache(workspaceId: string, userId: string): Promise<void> {
    await Promise.all([
      this.cacheService.del(CacheKey.workspace.byId(workspaceId)),
      this.cacheService.del(CacheKey.workspace.stats(workspaceId)),
      this.cacheService.del(CacheKey.workspace.members(workspaceId)),
      this.cacheService.delByPattern(CacheKey.user.workspaces(userId) + ':*'),
    ]);
  }
}
