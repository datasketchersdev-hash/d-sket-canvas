import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
  GoneException,
  HttpStatus,
} from '@nestjs/common';
import { BusinessException, ErrorCode, isDuplicateKeyError } from '../../common/errors';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  Canvas,
  CanvasStatus,
  ShareLink,
  CanvasPermission,
  CanvasPermissionRole,
  User,
  Team,
} from '../../entities';
import { IBaseRepository } from '../../common/database';
import { PermissionService } from '../permission';
import {
  CreateShareLinkDto,
  ShareLinkResponseDto,
  VerifyShareLinkPasswordDto,
  AccessShareLinkResponseDto,
  ShareViewerResponseDto,
  AddCanvasPermissionDto,
  UpdateCanvasPermissionDto,
  CanvasPermissionResponseDto,
  CanvasPermissionsListResponseDto,
} from './dto';
import {
  IShareLinkRepository,
  SHARING_CANVAS_REPOSITORY,
  SHARE_LINK_REPOSITORY,
  SHARING_PERMISSION_REPOSITORY,
  SHARING_USER_REPOSITORY,
  SHARING_TEAM_REPOSITORY,
} from './repositories';

/**
 * Sharing Service
 *
 * Handles share links and canvas permissions.
 */
const DEFAULT_BCRYPT_ROUNDS = 10;

@Injectable()
export class SharingService {
  private readonly logger = new Logger(SharingService.name);
  private readonly baseUrl: string;
  private readonly bcryptRounds: number;

  constructor(
    @Inject(SHARING_CANVAS_REPOSITORY)
    private readonly canvasRepository: IBaseRepository<Canvas>,
    @Inject(SHARE_LINK_REPOSITORY)
    private readonly shareLinkRepository: IShareLinkRepository,
    @Inject(SHARING_PERMISSION_REPOSITORY)
    private readonly permissionRepository: IBaseRepository<CanvasPermission>,
    @Inject(SHARING_USER_REPOSITORY)
    private readonly userRepository: IBaseRepository<User>,
    @Inject(SHARING_TEAM_REPOSITORY)
    private readonly teamRepository: IBaseRepository<Team>,
    private readonly permissionService: PermissionService,
    private readonly configService: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.baseUrl = this.configService.get<string>('APP_URL', 'http://localhost:3000');
    this.bcryptRounds = this.configService.get<number>(
      'security.bcryptRounds',
      DEFAULT_BCRYPT_ROUNDS,
    );
  }

  // ==================== Share Links ====================

  /**
   * Create a share link for a canvas
   */
  async createShareLink(
    canvasId: string,
    createDto: CreateShareLinkDto,
    userId: string,
  ): Promise<ShareLinkResponseDto> {
    const canvas = await this.canvasRepository.findById(canvasId);

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const canShare = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.EDITOR,
    );

    if (!canShare) {
      throw new ForbiddenException('You do not have permission to share this canvas');
    }

    const token = crypto.randomBytes(32).toString('hex');

    let passwordHash: string | null = null;
    if (createDto.password) {
      passwordHash = await bcrypt.hash(createDto.password, this.bcryptRounds);
    }

    const expiresIn = createDto.expiresIn || 7 * 24 * 60 * 60;
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    const savedLink = await this.shareLinkRepository.create({
      canvasId,
      token,
      role: createDto.role,
      passwordHash,
      maxUses: createDto.maxUses || null,
      expiresAt,
      createdBy: userId,
    });

    this.logger.log(
      `[sharing] action=create_link canvasId=${canvasId} linkId=${savedLink.id} userId=${userId} ` +
        `role=${createDto.role} hasPassword=${!!passwordHash} maxUses=${createDto.maxUses ?? 'unlimited'}`,
    );

    return this.formatShareLinkResponse(savedLink, userId);
  }

  /**
   * List share links for a canvas
   */
  async listShareLinks(canvasId: string, userId: string): Promise<ShareLinkResponseDto[]> {
    const canvas = await this.canvasRepository.findById(canvasId);

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const canManage = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.EDITOR,
    );

    if (!canManage) {
      throw new ForbiddenException('You do not have permission to view share links');
    }

    const links = await this.shareLinkRepository.findAll({
      where: { canvasId, isActive: true },
      relations: ['creator'],
      order: { createdAt: 'DESC' },
    });

    return links.map(link => this.formatShareLinkResponse(link, userId));
  }

  /**
   * Revoke a share link
   */
  async revokeShareLink(canvasId: string, linkId: string, userId: string): Promise<void> {
    const link = await this.shareLinkRepository.findOne({
      where: { id: linkId, canvasId },
    });

    if (!link) {
      throw new NotFoundException('Share link not found');
    }

    const canRevoke =
      link.createdBy === userId ||
      (await this.permissionService.checkCanvasPermission(
        userId,
        canvasId,
        CanvasPermissionRole.OWNER,
      ));

    if (!canRevoke) {
      throw new ForbiddenException('You do not have permission to revoke this share link');
    }

    await this.shareLinkRepository.update(link.id, { isActive: false });

    this.logger.log(
      `[sharing] action=revoke_link canvasId=${canvasId} linkId=${linkId} userId=${userId}`,
    );
  }

  /**
   * Access a canvas via share link
   */
  async accessShareLink(token: string): Promise<AccessShareLinkResponseDto> {
    const link = await this.findShareLinkForPublicAccess(token, 'Share link not found or has expired');
    this.validateShareLink(link);

    const requiresPassword = !!link.passwordHash;

    if (requiresPassword) {
      return {
        requiresPassword: true,
        role: link.role,
      };
    }

    await this.shareLinkRepository.atomicIncrementUseCount(link.id, link.maxUses);

    return {
      requiresPassword: false,
      canvas: {
        id: link.canvas.id,
        name: link.canvas.name,
        description: link.canvas.description,
      },
      role: link.role,
    };
  }

  /**
   * Verify share link password
   */
  async verifyShareLinkPassword(
    token: string,
    verifyDto: VerifyShareLinkPasswordDto,
  ): Promise<AccessShareLinkResponseDto> {
    const link = await this.findShareLinkForPublicAccess(token, 'Share link not found or has expired');
    this.validateShareLink(link);

    if (!link.passwordHash) {
      throw new BadRequestException('This share link does not require a password');
    }

    const isValid = await bcrypt.compare(verifyDto.password, link.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid password');
    }

    await this.shareLinkRepository.atomicIncrementUseCount(link.id, link.maxUses);

    return {
      requiresPassword: false,
      canvas: {
        id: link.canvas.id,
        name: link.canvas.name,
        description: link.canvas.description,
      },
      role: link.role,
    };
  }

  // ==================== Canvas Permissions ====================

  /**
   * List permissions for a canvas
   */
  async listPermissions(
    canvasId: string,
    userId: string,
  ): Promise<CanvasPermissionsListResponseDto> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      relations: ['owner'],
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const canView = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.VIEWER,
    );

    if (!canView) {
      throw new ForbiddenException('You do not have permission to view this canvas');
    }

    const permissions = await this.permissionRepository.findAll({
      where: { canvasId },
      relations: ['user', 'team', 'granter'],
      order: { grantedAt: 'ASC' },
    });

    return {
      permissions: permissions.map(perm => this.formatPermissionResponse(perm)),
      owner: {
        id: canvas.owner.id,
        name: canvas.owner.name,
        email: canvas.owner.email,
        avatar: canvas.owner.avatar,
      },
    };
  }

  /**
   * Add permission to a canvas
   */
  async addPermission(
    canvasId: string,
    addDto: AddCanvasPermissionDto,
    granterId: string,
  ): Promise<CanvasPermissionResponseDto> {
    const canvas = await this.canvasRepository.findById(canvasId);

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const permissions = await this.permissionService.getEffectivePermissions(granterId, canvasId);

    if (!permissions.canManagePermissions && !permissions.canShare) {
      throw new ForbiddenException('You do not have permission to share this canvas');
    }

    if (addDto.role === CanvasPermissionRole.OWNER) {
      throw new ForbiddenException('Cannot grant owner role');
    }

    let targetUserId = addDto.userId;
    const targetTeamId = addDto.teamId;

    if (!targetUserId && !targetTeamId && addDto.email) {
      const user = await this.userRepository.findOneBy({ email: addDto.email });
      if (!user) {
        throw new NotFoundException(`User with email "${addDto.email}" not found`);
      }
      targetUserId = user.id;
    }

    if (!targetUserId && !targetTeamId) {
      throw new BadRequestException('User ID, team ID, or email is required');
    }

    if (targetUserId) {
      const existingPerm = await this.permissionRepository.findOneBy({
        canvasId,
        userId: targetUserId,
      });
      if (existingPerm) {
        throw new BadRequestException('User already has permission on this canvas');
      }
    }

    if (targetTeamId) {
      const team = await this.teamRepository.findById(targetTeamId);
      if (!team) {
        throw new NotFoundException(`Team with ID "${targetTeamId}" not found`);
      }

      const existingPerm = await this.permissionRepository.findOneBy({
        canvasId,
        teamId: targetTeamId,
      });
      if (existingPerm) {
        throw new BadRequestException('Team already has permission on this canvas');
      }
    }

    let savedPerm: CanvasPermission;
    try {
      savedPerm = await this.permissionRepository.create({
        canvasId,
        userId: targetUserId || null,
        teamId: targetTeamId || null,
        role: addDto.role,
        grantedBy: granterId,
      });
    } catch (err: unknown) {
      // #275 #471: Concurrent addPermission calls can race past the findOne check above.
      if (isDuplicateKeyError(err)) {
        throw new BadRequestException(
          targetUserId
            ? 'User already has permission on this canvas'
            : 'Team already has permission on this canvas',
        );
      }
      throw err;
    }

    const fullPerm = await this.permissionRepository.findOne({
      where: { id: savedPerm.id },
      relations: ['user', 'team', 'granter'],
    });

    this.logger.log(
      `[sharing] action=add_permission canvasId=${canvasId} permissionId=${savedPerm.id} ` +
        `${targetUserId ? `targetUserId=${targetUserId}` : `targetTeamId=${targetTeamId}`} ` +
        `role=${addDto.role} grantedBy=${granterId}`,
    );

    return this.formatPermissionResponse(fullPerm!);
  }

  /**
   * Update a permission
   */
  async updatePermission(
    canvasId: string,
    permissionId: string,
    updateDto: UpdateCanvasPermissionDto,
    updaterId: string,
  ): Promise<CanvasPermissionResponseDto> {
    const permission = await this.permissionRepository.findOne({
      where: { id: permissionId, canvasId },
      relations: ['user', 'team', 'granter'],
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    const permissions = await this.permissionService.getEffectivePermissions(updaterId, canvasId);

    if (!permissions.canManagePermissions) {
      throw new ForbiddenException('You do not have permission to update permissions');
    }

    if (updateDto.role === CanvasPermissionRole.OWNER) {
      throw new ForbiddenException('Cannot grant owner role');
    }

    const affectedUserId = permission.userId;

    await this.permissionRepository.update(permissionId, { role: updateDto.role });

    // Reload with relations after update
    const savedPerm = await this.permissionRepository.findOne({
      where: { id: permissionId },
      relations: ['user', 'team', 'granter'],
    });

    // #1077: Invalidate permission cache so next access re-fetches the new role
    if (affectedUserId) {
      await this.permissionService.invalidateCanvasPermissionCache(canvasId, affectedUserId);
    }

    // #1076: Notify active WS sessions of the role change
    this.eventEmitter.emit('canvas.permission.changed', {
      canvasId,
      userId: affectedUserId,
      newRole: updateDto.role,
    });

    this.logger.log(
      `[sharing] action=update_permission canvasId=${canvasId} permissionId=${permissionId} ` +
        `affectedUserId=${affectedUserId ?? 'team'} newRole=${updateDto.role} updatedBy=${updaterId}`,
    );

    return this.formatPermissionResponse(savedPerm!);
  }

  /**
   * Remove a permission
   */
  async removePermission(canvasId: string, permissionId: string, removerId: string): Promise<void> {
    const permission = await this.permissionRepository.findOne({
      where: { id: permissionId, canvasId },
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    const permissions = await this.permissionService.getEffectivePermissions(removerId, canvasId);

    const isSelfRemoval = permission.userId === removerId;
    if (!permissions.canManagePermissions && !isSelfRemoval) {
      throw new ForbiddenException('You do not have permission to remove permissions');
    }

    const revokedUserId = permission.userId;

    await this.permissionRepository.delete(permissionId);

    // #1077: Invalidate permission cache immediately
    if (revokedUserId) {
      await this.permissionService.invalidateCanvasPermissionCache(canvasId, revokedUserId);
    }

    // #1076: Notify the gateway to forcibly disconnect the revoked user's WS sessions
    this.eventEmitter.emit('canvas.permission.revoked', {
      canvasId,
      userId: revokedUserId,
    });

    this.logger.log(
      `[sharing] action=remove_permission canvasId=${canvasId} permissionId=${permissionId} ` +
        `revokedUserId=${revokedUserId ?? 'team'} removedBy=${removerId} selfRemoval=${isSelfRemoval}`,
    );
  }

  // ==================== Share Viewer (Public) ====================

  /**
   * GET /canvas/share/:shareId — Public viewer endpoint
   */
  async getShareViewer(token: string): Promise<ShareViewerResponseDto> {
    const link = await this.findShareLinkForPublicAccess(token, 'Share link not found');

    if (!link.isActive) {
      throw new BusinessException(
        ErrorCode.SHARE_LINK_REVOKED,
        'This share link has been revoked',
        HttpStatus.FORBIDDEN,
      );
    }

    if (link.expiresAt && new Date() > link.expiresAt) {
      throw new BusinessException(
        ErrorCode.SHARE_LINK_EXPIRED,
        'This share link has expired',
        HttpStatus.GONE,
      );
    }

    if (link.passwordHash) {
      throw new BusinessException(
        ErrorCode.SHARE_LINK_PASSWORD_REQUIRED,
        'This share link requires a password. Use POST /share/:token/verify',
        HttpStatus.FORBIDDEN,
      );
    }

    await this.shareLinkRepository.atomicIncrementUseCount(link.id, link.maxUses);

    this.logger.log(
      `[sharing] action=access_link canvasId=${link.canvasId} linkId=${link.id} ` +
        `role=${link.role} useCount=${link.useCount + 1}/${link.maxUses ?? 'unlimited'}`,
    );

    return {
      canvasId: link.canvas.id,
      title: link.canvas.name,
      description: link.canvas.description ?? null,
      nodes: link.canvas.nodes ?? [],
      edges: link.canvas.edges ?? [],
      role: link.role,
    };
  }

  // ==================== Helper Methods ====================

  private async findShareLinkForPublicAccess(token: string, notFoundMessage: string): Promise<ShareLink> {
    const link = await this.shareLinkRepository.findOne({
      where: { token },
      relations: ['canvas'],
    });
    if (!link?.canvas || link.canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(notFoundMessage);
    }
    return link;
  }

  private validateShareLink(link: ShareLink): void {
    if (!link.isActive) {
      throw new NotFoundException('Share link has been revoked');
    }

    if (link.expiresAt && new Date() > link.expiresAt) {
      throw new NotFoundException('Share link has expired');
    }

    if (link.maxUses !== null && link.useCount >= link.maxUses) {
      throw new NotFoundException('Share link has reached maximum uses');
    }
  }

  private formatShareLinkResponse(link: ShareLink, _userId: string): ShareLinkResponseDto {
    return {
      id: link.id,
      canvasId: link.canvasId,
      url: `${this.baseUrl}/share/${link.token}`,
      token: link.token,
      role: link.role,
      isPasswordProtected: !!link.passwordHash,
      maxUses: link.maxUses,
      useCount: link.useCount,
      expiresAt: link.expiresAt,
      isActive: link.isActive,
      createdAt: link.createdAt,
      creator: link.creator
        ? {
            id: link.creator.id,
            name: link.creator.name,
          }
        : {
            id: link.createdBy,
            name: 'Unknown',
          },
    };
  }

  private formatPermissionResponse(perm: CanvasPermission): CanvasPermissionResponseDto {
    return {
      id: perm.id,
      canvasId: perm.canvasId,
      userId: perm.userId,
      teamId: perm.teamId,
      role: perm.role,
      grantedAt: perm.grantedAt,
      expiresAt: perm.expiresAt,
      user: perm.user
        ? {
            id: perm.user.id,
            name: perm.user.name,
            email: perm.user.email,
            avatar: perm.user.avatar,
          }
        : undefined,
      team: perm.team
        ? {
            id: perm.team.id,
            name: perm.team.name,
          }
        : undefined,
      grantedBy: perm.granter
        ? {
            id: perm.granter.id,
            name: perm.granter.name,
          }
        : {
            id: perm.grantedBy,
            name: 'Unknown',
          },
    };
  }
}
