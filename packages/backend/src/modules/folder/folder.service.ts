import { Injectable, Logger, Inject } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { Folder, Canvas, CanvasStatus } from '../../entities';
import { ITransactionManager, TRANSACTION_MANAGER } from '../../common/database';
import { BusinessException, ErrorCode, isDuplicateKeyError } from '../../common/errors';
import {
  CreateFolderDto,
  UpdateFolderDto,
  MoveFolderDto,
  FolderResponseDto,
  FolderDetailResponseDto,
  FolderTreeNodeDto,
  FolderBreadcrumbDto,
  FolderPathResponseDto,
  CanvasSummaryDto,
  FolderTreeQueryDto,
  FolderSearchQueryDto,
  FolderChildrenQueryDto,
} from './dto';
import { CacheService, CacheKeys } from '../../common/cache';
import {
  IFolderRepository,
  FOLDER_REPOSITORY,
  IFolderCanvasRepository,
  FOLDER_CANVAS_REPOSITORY,
} from './repositories';

/**
 * Folder Service
 *
 * Handles all folder-related business logic including:
 * - CRUD operations
 * - Tree operations (get tree, children, ancestors, descendants)
 * - Move and reorder operations
 * - Path management using materialized path pattern
 */
@Injectable()
export class FolderService {
  private readonly logger = new Logger(FolderService.name);
  private readonly CACHE_TTL_FOLDER_TREE = 300; // 5 minutes

  constructor(
    @Inject(FOLDER_REPOSITORY)
    private readonly folderRepository: IFolderRepository,
    @Inject(FOLDER_CANVAS_REPOSITORY)
    private readonly canvasRepository: IFolderCanvasRepository,
    private readonly cacheService: CacheService,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: ITransactionManager,
  ) {}

  // ==================== CRUD Operations ====================

  /**
   * Create a new folder
   * @param workspaceId - Workspace to create folder in
   * @param dto - Folder creation data
   * @param userId - User creating the folder
   * @returns Created folder
   */
  async create(
    workspaceId: string,
    dto: CreateFolderDto,
    _userId: string,
  ): Promise<FolderResponseDto> {
    this.logger.debug(`Creating folder "${dto.name}" in workspace ${workspaceId}`);

    // Check for duplicate name in same parent
    const existingFolder = await this.folderRepository.findOneBy({
      workspaceId,
      name: dto.name,
      parentId: dto.parentId ?? IsNull(),
    });

    if (existingFolder) {
      throw new BusinessException(
        ErrorCode.FOLDER_CONFLICT,
        `A folder with name "${dto.name}" already exists in this location`,
        409,
      );
    }

    // Validate parent exists if provided
    let parentPath = '/';
    if (dto.parentId) {
      const parent = await this.findByIdInternal(dto.parentId);
      if (parent.workspaceId !== workspaceId) {
        throw new BusinessException(
          ErrorCode.FOLDER_CROSS_WORKSPACE,
          'Parent folder must be in the same workspace',
          400,
        );
      }
      parentPath = parent.fullPath;
    }

    // Get max sort order for new folder position
    const maxSortOrder = await this.folderRepository.findMaxSortOrder(
      workspaceId,
      dto.parentId ?? null,
    );

    // Create folder
    let savedFolder: Folder;
    try {
      savedFolder = await this.folderRepository.create({
        name: dto.name,
        workspaceId,
        parentId: dto.parentId ?? null,
        path: parentPath,
        color: dto.color ?? null,
        iconUrl: dto.icon ?? null,
        sortOrder: maxSortOrder + 1,
        isArchived: false,
      });
    } catch (err: unknown) {
      // #274 #527: Catch DB-level unique constraint violation that can occur when two
      // concurrent requests race past the findOne check above.
      if (isDuplicateKeyError(err)) {
        throw new BusinessException(
          ErrorCode.FOLDER_CONFLICT,
          `A folder with name "${dto.name}" already exists in this location`,
          409,
        );
      }
      throw err;
    }
    this.logger.log(`Folder created: ${savedFolder.id}`);

    // Invalidate folder tree cache
    await this.cacheService.invalidateFolder(workspaceId, savedFolder.id);

    return this.mapToResponse(savedFolder);
  }

  /**
   * Get folder by ID
   * @param folderId - Folder ID
   * @returns Folder details
   */
  async findById(folderId: string): Promise<FolderResponseDto> {
    const folder = await this.findByIdInternal(folderId);
    return this.mapToResponse(folder);
  }

  /**
   * Get folder with children and canvases
   * @param folderId - Folder ID
   * @param query - Query options
   * @returns Folder with children
   */
  async findByIdWithChildren(
    folderId: string,
    query: FolderChildrenQueryDto = {},
  ): Promise<FolderDetailResponseDto> {
    const folder = await this.findByIdInternal(folderId);

    const children = await this.folderRepository.findChildrenByParent(folderId, {
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      includeArchived: query.includeArchived,
    });

    // Get canvases in folder
    let canvases: Canvas[] = [];
    if (query.includeCanvases !== false) {
      canvases = await this.canvasRepository.findAll({
        where: { folderId, status: CanvasStatus.ACTIVE },
        order: { updatedAt: 'DESC' },
      });
    }

    return this.mapToDetailResponse(folder, children, canvases);
  }

  /**
   * Update a folder
   * @param folderId - Folder ID
   * @param dto - Update data
   * @returns Updated folder
   */
  async update(folderId: string, dto: UpdateFolderDto): Promise<FolderResponseDto> {
    this.logger.debug(`Updating folder ${folderId}`);

    const folder = await this.findByIdInternal(folderId);

    // Check for duplicate name if name is being changed
    if (dto.name && dto.name !== folder.name) {
      const existingFolder = await this.folderRepository.findOneBy({
        workspaceId: folder.workspaceId,
        name: dto.name,
        parentId: folder.parentId ?? IsNull(),
      });

      if (existingFolder && existingFolder.id !== folderId) {
        throw new BusinessException(
          ErrorCode.FOLDER_CONFLICT,
          `A folder with name "${dto.name}" already exists in this location`,
          409,
        );
      }
    }

    // Build update data
    const updateData: Partial<Folder> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.color !== undefined) updateData.color = dto.color;
    if (dto.icon !== undefined) updateData.iconUrl = dto.icon;
    if (dto.isArchived !== undefined) updateData.isArchived = dto.isArchived;

    let savedFolder: Folder;
    try {
      savedFolder = await this.folderRepository.update(folderId, updateData);
    } catch (err: unknown) {
      // #274 #528: Guard against race condition where two concurrent renames collide at DB level.
      if (isDuplicateKeyError(err)) {
        throw new BusinessException(
          ErrorCode.FOLDER_CONFLICT,
          `A folder with name "${dto.name}" already exists in this location`,
          409,
        );
      }
      throw err;
    }
    this.logger.log(`Folder updated: ${savedFolder.id}`);

    // Invalidate folder tree cache
    await this.cacheService.invalidateFolder(folder.workspaceId, savedFolder.id);

    return this.mapToResponse(savedFolder);
  }

  /**
   * Soft delete a folder (move contents to parent)
   * @param folderId - Folder ID
   */
  async delete(folderId: string): Promise<void> {
    this.logger.debug(`Soft deleting folder ${folderId}`);

    const folder = await this.findByIdInternal(folderId);
    const parentId = folder.parentId;

    // Move direct child folders to parent
    await this.folderRepository.updateChildrenOnDelete(folderId, parentId, folder.path);

    // Move canvases to parent folder
    await this.canvasRepository.updateFolderIdByFolder(folderId, parentId);

    // Update paths for moved descendants
    await this.updateDescendantPaths(folderId, folder.fullPath, folder.path);

    // Delete the folder
    await this.folderRepository.delete(folderId);
    this.logger.log(`Folder soft deleted: ${folderId}`);

    // Invalidate folder tree cache
    await this.cacheService.invalidateFolder(folder.workspaceId, folderId);
  }

  /**
   * Hard delete a folder (delete contents permanently)
   * @param folderId - Folder ID
   */
  async hardDelete(folderId: string): Promise<void> {
    this.logger.debug(`Hard deleting folder ${folderId}`);

    const folder = await this.findByIdInternal(folderId);

    // Get all descendant folders (pass folder to avoid second lookup inside)
    const descendants = await this.getDescendantsInternal(folderId, folder);
    const allFolderIds = [folderId, ...descendants.map(d => d.id)];

    // Delete all canvases in this folder and descendants
    await this.canvasRepository.markDeletedByFolders(allFolderIds);

    // Delete all descendant folders then the folder itself
    if (descendants.length > 0) {
      await this.folderRepository.deleteBy({ id: In(descendants.map(d => d.id)) });
    }
    await this.folderRepository.delete(folderId);
    this.logger.log(`Folder hard deleted: ${folderId}`);

    // Invalidate folder tree cache
    await this.cacheService.invalidateFolder(folder.workspaceId, folderId);
  }

  // ==================== Tree Operations ====================

  /**
   * Get folder tree for a workspace (with caching)
   * @param workspaceId - Workspace ID
   * @param query - Tree query options
   * @returns Folder tree
   */
  async getTree(workspaceId: string, query: FolderTreeQueryDto = {}): Promise<FolderTreeNodeDto[]> {
    this.logger.debug(`Getting folder tree for workspace ${workspaceId}`);

    // Try cache first (only for default query)
    if (!query.maxDepth && !query.includeArchived && query.includeCanvases !== false) {
      const cacheKey = CacheKeys.folderTree(workspaceId);
      const cached = await this.cacheService.get<FolderTreeNodeDto[]>(cacheKey);
      if (cached) {
        this.logger.debug(`Cache hit for folder tree ${workspaceId}`);
        return cached;
      }
    }

    const maxDepth = query.maxDepth ?? 10;

    const folders = await this.folderRepository.findByWorkspaceOrdered(
      workspaceId,
      query.includeArchived ?? false,
    );

    // Get canvases grouped by folder if requested (with owner relation to avoid N+1)
    const canvasesByFolder: Map<string | null, Canvas[]> = new Map();
    if (query.includeCanvases !== false) {
      const folderIds = folders.map(f => f.id);

      // Canvases inside workspace folders
      const canvasesInFolders =
        folderIds.length > 0
          ? await this.canvasRepository.findAll({
              where: { folderId: In(folderIds), status: CanvasStatus.ACTIVE },
              relations: ['owner'],
              order: { updatedAt: 'DESC' },
            })
          : [];

      // Root canvases scoped to workspace via membership subquery
      const rootCanvases = await this.canvasRepository.findRootCanvasesByWorkspace(workspaceId);

      [...canvasesInFolders, ...rootCanvases].forEach(canvas => {
        const key = canvas.folderId;
        if (!canvasesByFolder.has(key)) {
          canvasesByFolder.set(key, []);
        }
        canvasesByFolder.get(key)!.push(canvas);
      });
    }

    // Build tree structure
    const tree = this.buildTree(folders, null, 0, maxDepth, canvasesByFolder);

    // Cache the result for default queries
    if (!query.maxDepth && !query.includeArchived && query.includeCanvases !== false) {
      const cacheKey = CacheKeys.folderTree(workspaceId);
      await this.cacheService.set(cacheKey, tree, this.CACHE_TTL_FOLDER_TREE);
    }

    return tree;
  }

  /**
   * Get children of a folder (folders + canvases)
   * @param folderId - Folder ID
   * @param query - Query options
   * @returns Array of folders and canvases
   */
  async getChildren(
    folderId: string,
    query: FolderChildrenQueryDto = {},
  ): Promise<{
    folders: FolderResponseDto[];
    canvases: CanvasSummaryDto[];
  }> {
    this.logger.debug(`Getting children of folder ${folderId}`);

    const folders = await this.folderRepository.findChildrenByParent(folderId, {
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      includeArchived: query.includeArchived,
    });

    // Get canvases (with owner relation to avoid N+1)
    let canvases: Canvas[] = [];
    if (query.includeCanvases !== false) {
      canvases = await this.canvasRepository.findAll({
        where: { folderId, status: CanvasStatus.ACTIVE },
        relations: ['owner'],
        order: { updatedAt: 'DESC' },
      });
    }

    return {
      folders: folders.map(f => this.mapToResponse(f)),
      canvases: canvases.map(c => this.mapCanvasToSummary(c)),
    };
  }

  /**
   * Get root level items for a workspace
   * @param workspaceId - Workspace ID
   * @param query - Query options
   * @returns Root folders and canvases
   */
  async getRootItems(
    workspaceId: string,
    query: FolderChildrenQueryDto = {},
  ): Promise<{
    folders: FolderResponseDto[];
    canvases: CanvasSummaryDto[];
  }> {
    this.logger.debug(`Getting root items for workspace ${workspaceId}`);

    const folders = await this.folderRepository.findRootFoldersByWorkspace(workspaceId, {
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      includeArchived: query.includeArchived,
    });

    // Get root canvases scoped to workspace via membership (Canvas has no workspaceId column)
    let canvases: Canvas[] = [];
    if (query.includeCanvases !== false) {
      canvases = await this.canvasRepository.findRootCanvasesByWorkspace(workspaceId);
    }

    return {
      folders: folders.map(f => this.mapToResponse(f)),
      canvases: canvases.map(c => this.mapCanvasToSummary(c)),
    };
  }

  /**
   * Get ancestor folders (breadcrumb)
   * @param folderId - Folder ID
   * @returns Array of ancestor folders
   */
  async getAncestors(folderId: string): Promise<FolderBreadcrumbDto[]> {
    this.logger.debug(`Getting ancestors of folder ${folderId}`);

    const folder = await this.findByIdInternal(folderId);
    const ancestorIds = folder.ancestorIds;

    if (ancestorIds.length === 0) {
      return [];
    }

    const ancestors = await this.folderRepository.findBy({ id: In(ancestorIds) });

    // Sort by depth (based on path)
    const sortedAncestors = ancestorIds
      .map(id => ancestors.find(a => a.id === id))
      .filter((a): a is Folder => a !== undefined);

    return sortedAncestors.map((a, index) => ({
      id: a.id,
      name: a.name,
      depth: index,
    }));
  }

  /**
   * Get all descendant folders
   * @param folderId - Folder ID
   * @returns Array of descendant folders
   */
  async getDescendants(folderId: string): Promise<FolderResponseDto[]> {
    const descendants = await this.getDescendantsInternal(folderId);
    return descendants.map(f => this.mapToResponse(f));
  }

  /**
   * Get human-readable path for a folder
   * @param folderId - Folder ID
   * @returns Folder path string
   */
  async getPath(folderId: string): Promise<FolderPathResponseDto> {
    this.logger.debug(`Getting path for folder ${folderId}`);

    const folder = await this.findByIdInternal(folderId);
    const ancestorIds = folder.ancestorIds;

    let ancestors: FolderBreadcrumbDto[] = [];
    if (ancestorIds.length > 0) {
      const ancestorFolders = await this.folderRepository.findBy({ id: In(ancestorIds) });
      const sorted = ancestorIds
        .map(id => ancestorFolders.find(a => a.id === id))
        .filter((a): a is Folder => a !== undefined);
      ancestors = sorted.map((a, index) => ({ id: a.id, name: a.name, depth: index }));
    }

    const pathSegments = [
      ...ancestors,
      { id: folder.id, name: folder.name, depth: ancestors.length },
    ];

    return {
      path: '/' + pathSegments.map(s => s.name).join('/'),
      segments: pathSegments,
    };
  }

  // ==================== Move Operations ====================

  /**
   * Move folder to a new parent
   *
   * #642: 순환 참조 체크와 실제 이동 사이의 TOCTOU race condition 수정.
   * ITransactionManager + advisory lock으로 체크-이동을 원자적으로 수행한다.
   *
   * @param folderId - Folder ID
   * @param dto - Move data
   * @returns Updated folder
   */
  async move(folderId: string, dto: MoveFolderDto): Promise<FolderResponseDto> {
    this.logger.debug(`Moving folder ${folderId} to parent ${dto.targetParentId}`);

    const targetParentId = dto.targetParentId ?? null;

    // Can't move to self — cheap check before acquiring lock
    if (targetParentId === folderId) {
      throw new BusinessException(
        ErrorCode.FOLDER_CIRCULAR_REFERENCE,
        'Cannot move folder to itself',
        400,
      );
    }

    // #642: advisory lock으로 순환 참조 체크와 이동을 원자적으로 수행
    const {
      savedFolder,
      workspaceId,
      oldPath: _oldPath,
      newFullPath: _newFullPath,
    } = await this.txManager.run(async tx => {
      const folderRepo = tx.getRepository(Folder);

      // Advisory lock on the folder being moved (replaces pessimistic_write)
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [folderId]);
      const folder = await folderRepo.findOneBy({ id: folderId });

      if (!folder) {
        throw new BusinessException(
          ErrorCode.FOLDER_NOT_FOUND,
          `Folder with ID "${folderId}" not found`,
          404,
        );
      }

      // Lock target parent to prevent concurrent structural changes
      let newPath = '/';
      if (targetParentId) {
        await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [targetParentId]);
        const targetParent = await folderRepo.findOneBy({ id: targetParentId });

        if (!targetParent) {
          throw new BusinessException(
            ErrorCode.FOLDER_NOT_FOUND,
            `Target folder with ID "${targetParentId}" not found`,
            404,
          );
        }

        if (targetParent.workspaceId !== folder.workspaceId) {
          throw new BusinessException(
            ErrorCode.FOLDER_CROSS_WORKSPACE,
            'Cannot move folder to a different workspace',
            400,
          );
        }

        // Circular reference check inside the lock — safe from concurrent moves
        if (targetParent.path.includes(`/${folderId}/`) || targetParent.id === folderId) {
          throw new BusinessException(
            ErrorCode.FOLDER_CIRCULAR_REFERENCE,
            'Cannot move folder to one of its descendants',
            400,
          );
        }

        newPath = targetParent.fullPath;
      }

      // Duplicate name check in target location
      const existingFolder = await folderRepo.findOne({
        where: {
          workspaceId: folder.workspaceId,
          name: folder.name,
          parentId: targetParentId ?? IsNull(),
        },
      });

      if (existingFolder && existingFolder.id !== folderId) {
        throw new BusinessException(
          ErrorCode.FOLDER_CONFLICT,
          `A folder with name "${folder.name}" already exists in the target location`,
          409,
        );
      }

      const oldPath = folder.fullPath;
      const oldParentId = folder.parentId;

      let sortOrder = folder.sortOrder;
      if (oldParentId !== targetParentId) {
        const maxRows = await tx.query(
          `SELECT MAX("sortOrder") as max FROM folders WHERE "workspaceId" = $1 AND "parentId" IS NOT DISTINCT FROM $2`,
          [folder.workspaceId, targetParentId ?? null],
        ) as Array<{ max: string | null }>;
        sortOrder = ((maxRows[0]?.max != null ? parseInt(maxRows[0].max, 10) : -1)) + 1;
      }

      const savedFolder = await folderRepo.update(folderId, {
        parentId: targetParentId,
        path: newPath,
        sortOrder,
      });
      const newFullPath = savedFolder.fullPath;

      // Update descendant paths inside the same transaction
      if (oldPath !== newFullPath) {
        await tx.query(
          `UPDATE folders SET path = REPLACE(path, $1, $2) WHERE path LIKE $3`,
          [oldPath, newFullPath, `${oldPath}%`],
        );
      }

      return { savedFolder, workspaceId: folder.workspaceId, oldPath, newFullPath };
    });

    this.logger.log(`Folder moved: ${folderId}`);

    // Invalidate folder tree cache
    await this.cacheService.invalidateFolder(workspaceId, folderId);

    return this.mapToResponse(savedFolder);
  }

  /**
   * Reorder a folder within its parent
   * @param folderId - Folder ID
   * @param newPosition - New position (0-indexed)
   */
  async reorder(folderId: string, newPosition: number): Promise<void> {
    this.logger.debug(`Reordering folder ${folderId} to position ${newPosition}`);

    const folder = await this.findByIdInternal(folderId);
    const currentPosition = folder.sortOrder;

    if (currentPosition === newPosition) {
      return;
    }

    // #640: Transaction + ORDER BY FOR UPDATE to atomize sortOrder shift
    await this.txManager.run(async tx => {
      const folderRepo = tx.getRepository(Folder);

      // Lock sibling rows in deterministic order to prevent deadlocks
      await tx.query(
        `SELECT id FROM folders WHERE "workspaceId" = $1 AND "parentId" IS NOT DISTINCT FROM $2 ORDER BY "sortOrder" FOR UPDATE`,
        [folder.workspaceId, folder.parentId ?? null],
      );

      if (newPosition < currentPosition) {
        await tx.query(
          `UPDATE folders SET "sortOrder" = "sortOrder" + 1
           WHERE "workspaceId" = $1
             AND "parentId" IS NOT DISTINCT FROM $2
             AND "sortOrder" >= $3 AND "sortOrder" < $4`,
          [folder.workspaceId, folder.parentId ?? null, newPosition, currentPosition],
        );
      } else {
        await tx.query(
          `UPDATE folders SET "sortOrder" = "sortOrder" - 1
           WHERE "workspaceId" = $1
             AND "parentId" IS NOT DISTINCT FROM $2
             AND "sortOrder" > $3 AND "sortOrder" <= $4`,
          [folder.workspaceId, folder.parentId ?? null, currentPosition, newPosition],
        );
      }

      await folderRepo.update(folderId, { sortOrder: newPosition });
    });

    this.logger.log(`Folder reordered: ${folderId} to position ${newPosition}`);
    await this.cacheService.invalidateFolder(folder.workspaceId, folderId);
  }

  // ==================== Search Operations ====================

  /**
   * Search folders in a workspace
   * @param workspaceId - Workspace ID
   * @param query - Search query
   * @returns Matching folders
   */
  async search(
    workspaceId: string,
    query: FolderSearchQueryDto,
  ): Promise<{
    items: FolderResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    this.logger.debug(`Searching folders in workspace ${workspaceId}`);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [folders, total] = await this.folderRepository.searchFolders(workspaceId, {
      q: query.q,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      includeArchived: query.includeArchived,
      skip,
      limit,
    });

    return {
      items: folders.map(f => this.mapToResponse(f)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // ==================== Helper Methods ====================

  /**
   * Check if a folder can be moved to target parent
   * (prevents circular references)
   */
  async canMoveTo(folderId: string, targetParentId: string): Promise<boolean> {
    if (!targetParentId) return true; // Moving to root is always safe

    const target = await this.findByIdInternal(targetParentId);
    // Check if target is a descendant of the folder being moved
    return !target.path.includes(`/${folderId}/`) && target.id !== folderId;
  }

  /**
   * Validate workspace membership
   */
  async validateWorkspaceAccess(_workspaceId: string, _userId: string): Promise<boolean> {
    // This should be handled by the WorkspacePermissionGuard
    // For now, return true - actual permission check is done at controller level
    return true;
  }

  /**
   * Get folder by ID (internal use)
   */
  private async findByIdInternal(folderId: string): Promise<Folder> {
    const folder = await this.folderRepository.findOneBy({ id: folderId });

    if (!folder) {
      throw new BusinessException(
        ErrorCode.FOLDER_NOT_FOUND,
        `Folder with ID "${folderId}" not found`,
        404,
      );
    }

    return folder;
  }

  /**
   * Get descendant folders (internal use)
   * @param folder - Optional pre-fetched folder to avoid a duplicate DB call
   */
  private async getDescendantsInternal(folderId: string, folder?: Folder): Promise<Folder[]> {
    const targetFolder = folder ?? (await this.findByIdInternal(folderId));
    const pathPattern = `${targetFolder.fullPath}%`;

    return this.folderRepository.findByPathPattern(pathPattern);
  }

  /**
   * Update descendant paths when a folder is moved
   */
  private async updateDescendantPaths(
    folderId: string,
    oldPath: string,
    newPath: string,
  ): Promise<void> {
    if (oldPath === newPath) return;

    await this.folderRepository.updateDescendantPaths(oldPath, newPath);
  }

  /**
   * Build tree structure from flat folder list
   */
  private buildTree(
    folders: Folder[],
    parentId: string | null,
    currentDepth: number,
    maxDepth: number,
    canvasesByFolder: Map<string | null, Canvas[]>,
  ): FolderTreeNodeDto[] {
    if (currentDepth >= maxDepth) {
      return [];
    }

    return folders
      .filter(f => f.parentId === parentId)
      .map(folder => ({
        id: folder.id,
        name: folder.name,
        color: folder.color,
        icon: folder.iconUrl,
        depth: currentDepth,
        isExpanded: false, // Could be loaded from user preferences
        sortOrder: folder.sortOrder,
        children: this.buildTree(folders, folder.id, currentDepth + 1, maxDepth, canvasesByFolder),
        canvases: (canvasesByFolder.get(folder.id) || []).map(c => this.mapCanvasToSummary(c)),
      }));
  }

  /**
   * Map Folder entity to FolderResponseDto
   */
  private mapToResponse(folder: Folder): FolderResponseDto {
    return {
      id: folder.id,
      name: folder.name,
      workspaceId: folder.workspaceId,
      parentId: folder.parentId,
      path: folder.path,
      color: folder.color,
      iconUrl: folder.iconUrl,
      sortOrder: folder.sortOrder,
      isArchived: folder.isArchived,
      depth: folder.depth,
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt,
    };
  }

  /**
   * Map Folder entity to FolderDetailResponseDto
   */
  private mapToDetailResponse(
    folder: Folder,
    children: Folder[],
    canvases: Canvas[],
  ): FolderDetailResponseDto {
    return {
      ...this.mapToResponse(folder),
      children: children.map(c => this.mapToResponse(c)),
      canvases: canvases.map(c => this.mapCanvasToSummary(c)),
      childFolderCount: children.length,
      canvasCount: canvases.length,
    };
  }

  /**
   * Map Canvas entity to CanvasSummaryDto
   */
  private mapCanvasToSummary(canvas: Canvas): CanvasSummaryDto {
    return {
      id: canvas.id,
      name: canvas.name,
      description: canvas.description,
      thumbnailUrl: canvas.thumbnailUrl,
      nodeCount: canvas.nodes?.length || 0,
      edgeCount: canvas.edges?.length || 0,
      updatedAt: canvas.updatedAt,
      sortOrder: 0, // Could be implemented with canvas sort order
    };
  }
}
