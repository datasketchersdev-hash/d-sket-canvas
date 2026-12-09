import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Inject,
} from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../common/errors';
import { withAdvisoryLock } from '../../common/db/advisory-lock';
import { assertNotPrivateHost } from '../../common/utils/ssrf.utils';
import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../../entities/canvas.entity';
import { ITransactionalManager, ITransactionManager, TRANSACTION_MANAGER } from '../../common/database';
import { PlanLimitService } from '../subscription/plan-limit.service';
import {
  CreateCanvasDto,
  ClaimGuestCanvasDto,
  UpdateCanvasDto,
  CanvasQueryDto,
  CanvasListDto,
  CanvasListItemDto,
  CanvasResponseDto,
  JsonCanvasExportDto,
} from './dto';
import { CacheService, CacheKeys } from '../../common/cache';
import { validateNodes, validateEdges } from './canvas-node.validator';
import { ICanvasRepository, CANVAS_REPOSITORY } from './repositories';
import { PermissionService } from '../permission/permission.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { buildCanvasCommitDelta, type CanvasCommitDelta } from './canvas-delta';

/**
 * Canvas Service
 *
 * Handles all canvas-related business logic including:
 * - CRUD operations
 * - JSON Canvas 1.0 validation
 * - Node and edge management
 * - Canvas duplication
 */
@Injectable()
export class CanvasService {
  private readonly logger = new Logger(CanvasService.name);
  private readonly CACHE_TTL_CANVAS_LIST = 300; // 5 minutes
  private readonly CACHE_TTL_CANVAS_DETAIL = 300; // 5 minutes

  static readonly MAX_NODES = 2000;
  static readonly MAX_EDGES = 5000;
  static readonly MAX_CANVAS_BYTES = 5 * 1024 * 1024; // 5 MB
  static readonly MAX_GUEST_NODES = 50;

  constructor(
    @Inject(CANVAS_REPOSITORY)
    private readonly canvasRepository: ICanvasRepository,
    private readonly cacheService: CacheService,
    private readonly planLimitService: PlanLimitService,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: ITransactionManager,
    private readonly permissionService: PermissionService,
    private readonly eventEmitter: EventEmitter2 = new EventEmitter2(),
  ) {}

  private async assertCanvasPermission(
    canvasId: string, userId: string, role: CanvasPermissionRole,
  ): Promise<void> {
    if (!(await this.permissionService.checkCanvasPermission(userId, canvasId, role))) {
      throw new ForbiddenException('You do not have permission to access this canvas');
    }
  }

  private assertCanvasOwner(canvas: { ownerId: string }, userId: string, action = 'modify'): void {
    if (canvas.ownerId !== userId) {
      throw new ForbiddenException(`You do not have permission to ${action} this canvas`);
    }
  }

  /**
   * Return the raw Canvas entity by ID without any permission check.
   * Used by other service layers (e.g. AiController delegation) that apply
   * their own access control after loading the entity.
   */
  async findById(id: string): Promise<Canvas | null> {
    return this.canvasRepository.findOneBy({ id });
  }

  async getWritableGraph(id: string, userId: string): Promise<Canvas> {
    return this.requireWritableGraph(await this.findById(id), id, userId);
  }

  /** Apply an internal graph change and its related writes in one transaction. */
  async commitGraph<T>(
    id: string,
    userId: string,
    prepare: (
      current: Pick<Canvas, 'nodes' | 'edges' | 'version'>,
      tx: ITransactionalManager,
    ) => Promise<{ value: T; graph?: Pick<Canvas, 'nodes' | 'edges'> }>,
    relatedWriteLock?: string,
  ): Promise<{ value: T; version: number }> {
    const { changed, delta, ...result } = await this.txManager.run(async tx => {
      // Related writers acquire their own lock before the canvas row lock.
      if (relatedWriteLock) await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [relatedWriteLock]);
      // Lock the row before reading so concurrent versioned writers cannot replace the graph we prepare from.
      await tx.query('SELECT "id" FROM "canvases" WHERE "id" = $1 FOR UPDATE', [id]);
      const repo = tx.getRepository(Canvas);
      const { nodes, edges, version } = await this.requireWritableGraph(
        await repo.findOneBy({ id }),
        id,
        userId,
      );
      const before = { nodes, edges, version };
      const { value, graph } = await prepare(structuredClone(before), tx);
      if (!graph) return { value, version, changed: false };

      this.validateCanvasLimits(graph.nodes, graph.edges);
      validateNodes(graph.nodes);
      validateEdges(graph.edges, graph.nodes);
      const rows = await tx.query(
        'UPDATE "canvases" SET "nodes"=$1::jsonb, "edges"=$2::jsonb, "version"="version"+1, "updatedAt"=NOW() WHERE "id"=$3 AND "version"=$4 RETURNING "version"',
        [JSON.stringify(graph.nodes), JSON.stringify(graph.edges), id, version],
      );
      const updated = Array.isArray(rows[0]) ? rows[0] : rows;
      if (updated.length !== 1) {
        throw new ConflictException('Canvas changed while committing the graph');
      }
      const nextVersion = version + 1;
      return {
        value, version: nextVersion, changed: true,
        delta: buildCanvasCommitDelta(id, before, { ...graph, version: nextVersion }),
      };
    });
    if (changed) await this.notifyCanvasCommitted(id, userId, delta);
    return result;
  }

  private async requireWritableGraph(canvas: Canvas | null, id: string, userId: string): Promise<Canvas> {
    if (!canvas || canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }
    await this.assertCanvasPermission(id, userId, CanvasPermissionRole.EDITOR);
    return canvas;
  }

  private async notifyCanvasCommitted(id: string, userId: string, delta?: CanvasCommitDelta): Promise<void> {
    await this.cacheService.invalidateCanvas(id, userId);
    this.eventEmitter.emit('canvas.committed', { canvasId: id, userId, ...(delta ? { delta } : {}) });
  }

  /**
   * Create a new canvas
   * @param userId - ID of the user creating the canvas
   * @param dto - Canvas creation data
   * @returns Created canvas
   */
  async create(userId: string, dto: CreateCanvasDto): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] create start: userId=${userId}`);

    // Canvas size / content validation — done before acquiring lock (cheap, no DB I/O)
    this.validateCanvasLimits(dto.nodes, dto.edges);
    if (dto.nodes?.length) {
      validateNodes(dto.nodes as CanvasNode[]);
    }
    if (dto.edges?.length && dto.nodes?.length) {
      validateEdges(dto.edges as CanvasEdge[], dto.nodes as CanvasNode[]);
    }

    // Plan limit features fetched outside transaction (read-only, no structural change)
    const features = await this.planLimitService.getFeatures(userId);

    // #630: 한도 체크와 캔버스 생성을 트랜잭션으로 묶어 race condition 방지
    const savedCanvas = await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);

      if (features.maxCanvasesPerWorkspace !== -1) {
        // advisory lock으로 동일 userId의 동시 생성 요청 직렬화 (#1179)
        // setLock('pessimistic_write') + getCount() 조합은 PG가 거부:
        //   'FOR UPDATE is not allowed with aggregate functions'
        await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

        const currentCount = await canvasRepo.count({
          ownerId: userId,
          status: CanvasStatus.ACTIVE,
        } as Parameters<typeof canvasRepo.count>[0]);

        if (currentCount >= features.maxCanvasesPerWorkspace) {
          throw new BusinessException(
            ErrorCode.PLAN_CANVAS_LIMIT,
            `캔버스 한도(${features.maxCanvasesPerWorkspace}개)를 초과했습니다. Pro로 업그레이드하세요.`,
            403,
            { limit: features.maxCanvasesPerWorkspace, current: currentCount },
          );
        }
      }

      return canvasRepo.create({
        name: dto.name,
        description: dto.description || null,
        folderId: dto.folderId || null,
        ownerId: userId,
        nodes: (dto.nodes as CanvasNode[]) || [],
        edges: (dto.edges as CanvasEdge[]) || [],
        status: CanvasStatus.ACTIVE,
        version: 1,
      });
    });

    this.logger.log(
      `[canvas] action=create canvasId=${savedCanvas.id} userId=${userId} name="${savedCanvas.name ?? ''}"`,
    );

    return this.mapToResponse(savedCanvas);
  }

  /**
   * Claim a browser-local guest canvas for the authenticated user.
   */
  async claimGuestCanvas(userId: string, dto: ClaimGuestCanvasDto): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] claim guest start: userId=${userId}`);

    const nodes = (dto.nodes as CanvasNode[]) ?? [];
    const edges = (dto.edges as CanvasEdge[]) ?? [];

    if (nodes.length > CanvasService.MAX_GUEST_NODES) {
      throw new BadRequestException(
        `Guest node limit exceeded: ${nodes.length} nodes (max ${CanvasService.MAX_GUEST_NODES})`,
      );
    }

    this.validateCanvasLimits(nodes, edges);
    if (nodes.length) {
      validateNodes(nodes);
    }
    if (edges.length && nodes.length) {
      validateEdges(edges, nodes);
    }

    const features = await this.planLimitService.getFeatures(userId);
    const name = dto.name ?? dto.title ?? 'Guest Canvas';

    const savedCanvas = await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);

      if (features.maxCanvasesPerWorkspace !== -1) {
        await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

        const currentCount = await canvasRepo.count({ ownerId: userId, status: CanvasStatus.ACTIVE });

        if (currentCount >= features.maxCanvasesPerWorkspace) {
          throw new BusinessException(
            ErrorCode.PLAN_CANVAS_LIMIT,
            `캔버스 한도(${features.maxCanvasesPerWorkspace}개)를 초과했습니다. Pro로 업그레이드하세요.`,
            403,
            { limit: features.maxCanvasesPerWorkspace, current: currentCount },
          );
        }
      }

      return canvasRepo.create({
        name,
        description: null,
        folderId: null,
        ownerId: userId,
        nodes,
        edges,
        viewport: dto.viewport ?? { x: 0, y: 0, zoom: 1 },
        settings: dto.settings ?? {},
        status: CanvasStatus.ACTIVE,
        isPublic: false,
        publicSlug: null,
        thumbnailUrl: null,
        version: 1,
      });
    });

    this.logger.log(
      `[canvas] action=claim_guest canvasId=${savedCanvas.id} userId=${userId} name="${savedCanvas.name ?? ''}"`,
    );

    return this.mapToResponse(savedCanvas);
  }

  /**
   * Get all canvases for a user with pagination and filtering
   * @param userId - User ID
   * @param query - Query parameters for filtering and pagination
   * @returns Paginated list of canvases
   */
  async findAll(userId: string, query: CanvasQueryDto): Promise<CanvasListDto> {
    this.logger.debug(`[canvas] findAll: userId=${userId}`);

    const {
      page = 1,
      limit = 20,
      status,
      search,
      folderId,
      sortBy = 'updatedAt',
      sortOrder = 'DESC',
      isPublic,
    } = query;

    const skip = (page - 1) * limit;

    const { entities: canvases, raw, total } = await this.canvasRepository.findListWithCounts({
      userId,
      status,
      search,
      folderId,
      isPublic,
      sortBy,
      sortOrder,
      skip,
      limit,
    });

    // Build a lookup map: canvas_id → raw row (contains SQL-computed counts)
    const rawMap = new Map<string, Record<string, string>>(
      raw.map(r => [r.canvas_id as string, r as Record<string, string>]),
    );

    // Map to list items
    const items: CanvasListItemDto[] = canvases.map(canvas => ({
      id: canvas.id,
      name: canvas.name,
      description: canvas.description,
      status: canvas.status,
      isPublic: canvas.isPublic,
      thumbnailUrl: canvas.thumbnailUrl,
      nodeCount: parseInt(rawMap.get(canvas.id)?.node_count ?? '0', 10),
      edgeCount: parseInt(rawMap.get(canvas.id)?.edge_count ?? '0', 10),
      createdAt: canvas.createdAt,
      updatedAt: canvas.updatedAt,
      owner: canvas.owner
        ? {
            id: canvas.owner.id,
            name: canvas.owner.name,
            avatar: canvas.owner.avatar,
          }
        : undefined,
    }));

    return CanvasListDto.create(items, total, page, limit);
  }

  /**
   * Get a single canvas by ID with permission check (with caching)
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @returns Canvas details
   * @throws NotFoundException if canvas not found
   * @throws ForbiddenException if user doesn't have access
   */
  async findOne(id: string, userId: string): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] findOne: canvasId=${id} userId=${userId}`);

    const current = await this.canvasRepository.findOne({
      where: { id },
      select: { id: true, ownerId: true, status: true, version: true, updatedAt: true },
    });
    if (!current) throw new NotFoundException(`Canvas with ID "${id}" not found`);

    // The fresh owner row is sufficient to authorize its owner. Recheck all other grants on every read.
    const authorizedAsOwner = current.ownerId === userId;
    if (!authorizedAsOwner) await this.assertCanvasPermission(id, userId, CanvasPermissionRole.VIEWER);

    // The DTO is the same for every authorized viewer. Compare the last write as well as the
    // version because metadata changes such as thumbnail updates can keep the graph version.
    const cacheKey = CacheKeys.canvasDetail(id);
    const cached = await this.cacheService.get<CanvasResponseDto>(cacheKey);
    if (
      cached && cached.version === current.version && cached.ownerId === current.ownerId &&
      cached.status === current.status && new Date(cached.updatedAt).getTime() === new Date(current.updatedAt).getTime()
    ) {
      this.logger.debug(`[canvas] cache_hit: canvasId=${id}`);
      return cached;
    }

    const canvas = await this.canvasRepository.findDetailById(id);

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }

    if (authorizedAsOwner && canvas.ownerId !== userId) {
      await this.assertCanvasPermission(id, userId, CanvasPermissionRole.VIEWER);
    }

    // Check access permission
    const isOwner = canvas.ownerId === userId;

    // Don't show deleted canvases to non-owners
    if (canvas.status === CanvasStatus.DELETED && !isOwner) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }

    const response = this.mapToResponse(canvas);

    // Cache the result
    await this.cacheService.set(cacheKey, response, this.CACHE_TTL_CANVAS_DETAIL);

    return response;
  }

  /**
   * Update a canvas with optimistic locking support
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @param dto - Update data
   * @param expectedVersion - Expected version for optimistic locking (required)
   * @returns Updated canvas
   * @throws NotFoundException if canvas not found
   * @throws ForbiddenException if user is not the owner
   * @throws ConflictException if version mismatch (concurrent update detected)
   */
  async update(
    id: string,
    userId: string,
    dto: UpdateCanvasDto,
    expectedVersion?: number,
  ): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] update start: canvasId=${id} userId=${userId}`);

    const canvas = await this.canvasRepository.findOne({ where: { id } });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }

    await this.assertCanvasPermission(id, userId, CanvasPermissionRole.EDITOR);
    // Sharing/publication, deletion and folder placement remain owner-managed.
    if (['folderId', 'status', 'isPublic', 'publicSlug'].some(key =>
      (dto as unknown as Record<string, unknown>)[key] !== undefined,
    )) {
      this.assertCanvasOwner(canvas, userId, 'manage');
    }

    // Whole-graph writes require the version of the snapshot being edited.
    if ((dto.nodes !== undefined || dto.edges !== undefined) && expectedVersion === undefined) {
      throw new ConflictException({ code: 'VERSION_REQUIRED', message: 'Canvas version is required. Reload before saving.' });
    }

    // Optimistic locking: check version only when provided
    if (expectedVersion !== undefined && canvas.version !== expectedVersion) {
      this.logger.warn(
        `Concurrent update detected for canvas ${id}. ` +
          `Expected version: ${expectedVersion}, Current version: ${canvas.version}`,
      );
      throw new ConflictException({
        message: 'Canvas has been modified by another user. Please refresh and try again.',
        code: 'VERSION_CONFLICT',
        currentVersion: canvas.version,
        expectedVersion,
      });
    }

    // Canvas size limits (merge with existing data for accurate check)
    this.validateCanvasLimits(dto.nodes ?? canvas.nodes, dto.edges ?? canvas.edges);

    // Validate nodes and edges if being updated
    if (dto.nodes?.length) {
      validateNodes(dto.nodes as CanvasNode[]);
    }
    if (dto.edges?.length) {
      const nodesToValidate = dto.nodes || canvas.nodes;
      validateEdges(dto.edges as CanvasEdge[], nodesToValidate as CanvasNode[]);
    }

    // Atomic optimistic locking: UPDATE ... WHERE version = :expected
    // This single query prevents race conditions between findOne and save.
    const newVersion = canvas.version + 1;
    const updateFields: Record<string, unknown> = { version: newVersion };
    if (dto.name !== undefined) updateFields.name = dto.name;
    if (dto.description !== undefined) updateFields.description = dto.description;
    if (dto.folderId !== undefined) updateFields.folderId = dto.folderId;
    if (dto.nodes !== undefined) updateFields.nodes = dto.nodes;
    if (dto.edges !== undefined) updateFields.edges = dto.edges;
    if (dto.status !== undefined) updateFields.status = dto.status;
    if (dto.isPublic !== undefined) updateFields.isPublic = dto.isPublic;
    if (dto.publicSlug !== undefined) updateFields.publicSlug = dto.publicSlug;
    if (dto.thumbnailUrl !== undefined) updateFields.thumbnailUrl = dto.thumbnailUrl;
    if (dto.viewport !== undefined) updateFields.viewport = { ...canvas.viewport, ...dto.viewport };
    if (dto.settings !== undefined) updateFields.settings = { ...canvas.settings, ...dto.settings };

    const affected = await this.canvasRepository.atomicOptimisticUpdate(
      id,
      updateFields,
      canvas.version,
    );

    if (affected === 0) {
      throw new ConflictException({
        message: 'Canvas has been modified by another user. Please refresh and try again.',
        code: 'VERSION_CONFLICT',
        currentVersion: canvas.version,
        expectedVersion,
      });
    }

    this.logger.log(`[canvas] action=update canvasId=${id} userId=${userId} version=${newVersion}`);
    const snapshotRequired = ['description', 'folderId', 'status', 'isPublic', 'publicSlug', 'thumbnailUrl']
      .some(key => key in updateFields);
    const delta = snapshotRequired ? undefined
      : buildCanvasCommitDelta(id, canvas, { ...canvas, ...updateFields, version: newVersion });
    await this.notifyCanvasCommitted(id, userId, delta);

    // Re-fetch for response (version is now newVersion)
    const updated = await this.canvasRepository.findOne({
      where: { id },
      relations: ['owner', 'folder'],
    });
    return this.mapToResponse(updated!);
  }

  /**
   * Soft delete a canvas
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @throws NotFoundException if canvas not found
   * @throws ForbiddenException if user is not the owner
   */
  async remove(id: string, userId: string): Promise<void> {
    this.logger.debug(`[canvas] delete start: canvasId=${id} userId=${userId}`);

    const canvas = await this.canvasRepository.findOne({
      where: { id },
      select: { id: true, ownerId: true, status: true },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }

    this.assertCanvasOwner(canvas, userId, 'delete');

    // Soft delete by setting status (#1029: update() avoids save() nullable FK issue)
    await this.canvasRepository.update(id, { status: CanvasStatus.DELETED });

    // Invalidate cache on delete
    await this.cacheService.invalidateCanvas(id, userId);

    this.logger.log(`[canvas] action=soft_delete canvasId=${id} userId=${userId}`);
  }

  /**
   * Duplicate a canvas
   * @param id - Canvas ID to duplicate
   * @param userId - User ID (will be the owner of the new canvas)
   * @returns Duplicated canvas
   * @throws NotFoundException if canvas not found
   * @throws ForbiddenException if user doesn't have access
   */
  async duplicate(id: string, userId: string): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] duplicate start: canvasId=${id} userId=${userId}`);

    const originalCanvas = await this.canvasRepository.findOneBy({ id });

    if (!originalCanvas) {
      throw new NotFoundException(`Canvas with ID "${id}" not found`);
    }

    const isOwner = originalCanvas.ownerId === userId;
    if (!isOwner && !originalCanvas.isPublic) {
      throw new ForbiddenException('You do not have permission to duplicate this canvas');
    }

    const savedCanvas = await this.cloneCanvas(originalCanvas, userId, {
      name: `${originalCanvas.name} (Copy)`,
      folderId: isOwner ? originalCanvas.folderId : null,
    });
    this.logger.log(
      `[canvas] action=duplicate sourceCanvasId=${id} canvasId=${savedCanvas.id} userId=${userId}`,
    );

    return this.mapToResponse(savedCanvas);
  }

  /**
   * Bulk update nodes on a canvas
   *
   * #632: pessimistic_write lock으로 동시 덮어쓰기 방지.
   *
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @param nodes - New nodes array
   * @returns Updated canvas
   */
  async updateNodes(id: string, userId: string, nodes: CanvasNode[], expectedVersion?: number): Promise<CanvasResponseDto> {
    this.logger.debug(
      `[canvas] updateNodes start: canvasId=${id} userId=${userId} count=${nodes.length}`,
    );

    // Validate input before acquiring lock
    validateNodes(nodes);

    const { savedCanvas, delta } = await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);

      // #632 / #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
      const canvas = await withAdvisoryLock(tx, `canvas:update:${id}`, () =>
        canvasRepo.findOne({ where: { id }, relations: ['owner', 'folder'] }),
      );

      if (!canvas) {
        throw new NotFoundException(`Canvas with ID "${id}" not found`);
      }

      await this.assertCanvasPermission(id, userId, CanvasPermissionRole.EDITOR);

      // Remove edges that reference deleted nodes
      const nodeIds = new Set(nodes.map(n => n.id));
      const invalidEdges = canvas.edges.filter(
        e => !nodeIds.has(e.fromNode) || !nodeIds.has(e.toNode),
      );
      let currentEdges = canvas.edges;
      if (invalidEdges.length > 0) {
        currentEdges = canvas.edges.filter(e => nodeIds.has(e.fromNode) && nodeIds.has(e.toNode));
        this.logger.warn(
          `[canvas] orphaned_edges removed: canvasId=${id} count=${invalidEdges.length}`,
        );
      }

      this.validateCanvasLimits(nodes, currentEdges);
      if (expectedVersion === undefined || canvas.version !== expectedVersion) {
        throw new ConflictException('Canvas version is required and must match before a bulk update');
      }
      // Keep this write inside the existing transaction and advisory lock, with a CAS predicate.
      const rows = await tx.query(
        'UPDATE "canvases" SET "nodes"=$1::jsonb, "edges"=$2::jsonb, "version"="version"+1, "updatedAt"=NOW() WHERE "id"=$3 AND "version"=$4 RETURNING "version", "updatedAt"',
        [JSON.stringify(nodes), JSON.stringify(currentEdges), id, expectedVersion],
      );
      const changed = Array.isArray(rows[0]) ? rows[0] : rows;
      if (changed.length !== 1) throw new ConflictException('Canvas changed while updating nodes');
      const savedCanvas = { ...canvas, nodes, edges: currentEdges, version: canvas.version + 1, updatedAt: new Date() };
      return { savedCanvas, delta: buildCanvasCommitDelta(id, canvas, savedCanvas) };
    });

    this.logger.log(
      `[canvas] action=update_nodes canvasId=${id} userId=${userId} count=${nodes.length} version=${savedCanvas.version}`,
    );

    await this.notifyCanvasCommitted(id, userId, delta);

    return this.mapToResponse(savedCanvas);
  }

  /**
   * Bulk update edges on a canvas
   *
   * #632: pessimistic_write lock으로 동시 덮어쓰기 방지.
   *
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @param edges - New edges array
   * @returns Updated canvas
   */
  async updateEdges(id: string, userId: string, edges: CanvasEdge[], expectedVersion?: number): Promise<CanvasResponseDto> {
    this.logger.debug(
      `[canvas] updateEdges start: canvasId=${id} userId=${userId} count=${edges.length}`,
    );

    const { savedCanvas, delta } = await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);

      // #632 / #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
      const canvas = await withAdvisoryLock(tx, `canvas:update:${id}`, () =>
        canvasRepo.findOne({ where: { id }, relations: ['owner', 'folder'] }),
      );

      if (!canvas) {
        throw new NotFoundException(`Canvas with ID "${id}" not found`);
      }

      await this.assertCanvasPermission(id, userId, CanvasPermissionRole.EDITOR);

      // Validate edges against nodes locked in this transaction
      validateEdges(edges, canvas.nodes);

      this.validateCanvasLimits(canvas.nodes, edges);
      if (expectedVersion === undefined || canvas.version !== expectedVersion) {
        throw new ConflictException('Canvas version is required and must match before a bulk update');
      }
      const rows = await tx.query(
        'UPDATE "canvases" SET "edges"=$1::jsonb, "version"="version"+1, "updatedAt"=NOW() WHERE "id"=$2 AND "version"=$3 RETURNING "version", "updatedAt"',
        [JSON.stringify(edges), id, expectedVersion],
      );
      const changed = Array.isArray(rows[0]) ? rows[0] : rows;
      if (changed.length !== 1) throw new ConflictException('Canvas changed while updating edges');
      const savedCanvas = { ...canvas, edges, version: canvas.version + 1, updatedAt: new Date() };
      return { savedCanvas, delta: buildCanvasCommitDelta(id, canvas, savedCanvas) };
    });

    this.logger.log(
      `[canvas] action=update_edges canvasId=${id} userId=${userId} count=${edges.length} version=${savedCanvas.version}`,
    );

    await this.notifyCanvasCommitted(id, userId, delta);

    return this.mapToResponse(savedCanvas);
  }

  /**
   * Export canvas in JSON Canvas 1.0 format
   * @param id - Canvas ID
   * @param userId - User ID for permission check
   * @returns JSON Canvas format data
   */
  async exportAsJsonCanvas(id: string, userId: string): Promise<JsonCanvasExportDto> {
    this.logger.debug(`[canvas] export start: canvasId=${id} format=json-canvas`);

    const canvas = await this.findOne(id, userId);

    return {
      nodes: canvas.nodes,
      edges: canvas.edges,
    };
  }

  // ==================== Folder Operations ====================

  /**
   * Move canvas to a folder
   * @param canvasId - Canvas ID
   * @param folderId - Target folder ID (null for root)
   * @param userId - User ID for permission check
   * @returns Updated canvas
   */
  async moveToFolder(
    canvasId: string,
    folderId: string | null,
    userId: string,
  ): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] move start: canvasId=${canvasId} folderId=${folderId}`);

    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      relations: ['owner', 'folder'],
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    this.assertCanvasOwner(canvas, userId, 'move');

    // Use update() instead of save() because TypeORM save() may skip null values
    await this.canvasRepository.update(canvasId, {
      folderId: folderId as string | null,
      version: canvas.version + 1,
    });

    this.logger.log(
      `[canvas] action=move canvasId=${canvasId} folderId=${folderId} userId=${userId}`,
    );

    // #380: Invalidate cache so findOne does not return stale folderId
    await this.cacheService.invalidateCanvas(canvasId, userId);

    // Refetch to return fresh data
    const updatedCanvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      relations: ['owner', 'folder'],
    });

    if (!updatedCanvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found after update`);
    }

    return this.mapToResponse(updatedCanvas);
  }

  /**
   * Reorder canvas within its folder
   * @param canvasId - Canvas ID
   * @param newPosition - New position (0-indexed)
   * @param userId - User ID for permission check
   */
  async reorderInFolder(canvasId: string, newPosition: number, userId: string): Promise<void> {
    this.logger.debug(`[canvas] reorder start: canvasId=${canvasId} newPosition=${newPosition}`);

    if (newPosition < 0) {
      throw new BadRequestException('newPosition must be >= 0');
    }

    await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);

      const canvas = await canvasRepo.findOneBy({ id: canvasId });
      if (!canvas) {
        throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
      }

      this.assertCanvasOwner(canvas, userId, 'reorder');

      const oldPosition = canvas.position;
      if (oldPosition === newPosition) return;

      // #1008: Shift sibling canvases in the same folder to maintain
      // a consistent 0-based position sequence without gaps.
      if (newPosition < oldPosition) {
        // Moving up: increment positions of canvases between [newPosition, oldPosition)
        await tx.query(
          `UPDATE canvas SET position = position + 1
           WHERE "folderId" IS NOT DISTINCT FROM $1
             AND id != $2
             AND position >= $3 AND position < $4`,
          [canvas.folderId, canvasId, newPosition, oldPosition],
        );
      } else {
        // Moving down: decrement positions of canvases between (oldPosition, newPosition]
        await tx.query(
          `UPDATE canvas SET position = position - 1
           WHERE "folderId" IS NOT DISTINCT FROM $1
             AND id != $2
             AND position > $3 AND position <= $4`,
          [canvas.folderId, canvasId, oldPosition, newPosition],
        );
      }

      await canvasRepo.update(canvasId, { position: newPosition });
    });

    this.logger.log(
      `[canvas] action=reorder canvasId=${canvasId} userId=${userId} newPosition=${newPosition}`,
    );
  }

  /**
   * Copy canvas to a folder
   * @param canvasId - Canvas ID to copy
   * @param folderId - Target folder ID (null for same location)
   * @param newName - Optional new name for the copy
   * @param userId - User ID
   * @returns Copied canvas
   */
  async copyToFolder(
    canvasId: string,
    folderId: string | null | undefined,
    newName: string | undefined,
    userId: string,
  ): Promise<CanvasResponseDto> {
    this.logger.debug(`[canvas] copy start: canvasId=${canvasId} folderId=${folderId}`);

    const originalCanvas = await this.canvasRepository.findOneBy({ id: canvasId });

    if (!originalCanvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    // Check access permission
    const isOwner = originalCanvas.ownerId === userId;
    if (!isOwner && !originalCanvas.isPublic) {
      throw new ForbiddenException('You do not have permission to copy this canvas');
    }

    // Determine target folder
    const targetFolderId =
      folderId !== undefined ? folderId : isOwner ? originalCanvas.folderId : null;

    const savedCanvas = await this.cloneCanvas(originalCanvas, userId, {
      name: newName || `${originalCanvas.name} (Copy)`,
      folderId: targetFolderId,
    });
    this.logger.log(
      `[canvas] action=copy sourceCanvasId=${canvasId} canvasId=${savedCanvas.id} userId=${userId} folderId=${folderId}`,
    );

    return this.mapToResponse(savedCanvas);
  }

  /**
   * #1031: Shared canvas clone logic used by duplicate() and copyToFolder().
   * Creates and persists a new canvas entity copied from the original.
   */
  private async cloneCanvas(
    original: Canvas,
    ownerId: string,
    opts: { name: string; folderId: string | null | undefined },
  ): Promise<Canvas> {
    return this.canvasRepository.create({
      name: opts.name,
      description: original.description,
      ownerId,
      folderId: opts.folderId ?? null,
      nodes: [...original.nodes],
      edges: [...original.edges],
      viewport: { ...original.viewport },
      settings: { ...original.settings },
      status: CanvasStatus.ACTIVE,
      isPublic: false,
      publicSlug: null,
      thumbnailUrl: null,
      version: 1,
    });
  }

  /**
   * Validate JSON Canvas data structure
   * @param data - Data to validate
   * @returns Whether the data is valid
   */
  validateJsonCanvas(data: { nodes?: unknown[]; edges?: unknown[] }): {
    valid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    // Validate nodes
    if (data.nodes && Array.isArray(data.nodes)) {
      try {
        validateNodes(data.nodes as CanvasNode[]);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : 'Invalid nodes');
      }
    }

    // Validate edges if nodes exist
    if (data.edges && Array.isArray(data.edges) && data.nodes) {
      try {
        validateEdges(data.edges as CanvasEdge[], data.nodes as CanvasNode[]);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : 'Invalid edges');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  private validateCanvasLimits(nodes?: unknown[], edges?: unknown[]): void {
    if (nodes && nodes.length > CanvasService.MAX_NODES) {
      throw new BadRequestException(
        `Node limit exceeded: ${nodes.length} nodes (max ${CanvasService.MAX_NODES})`,
      );
    }
    if (edges && edges.length > CanvasService.MAX_EDGES) {
      throw new BadRequestException(
        `Edge limit exceeded: ${edges.length} edges (max ${CanvasService.MAX_EDGES})`,
      );
    }
    if (nodes || edges) {
      const payloadSize = Buffer.byteLength(
        JSON.stringify({ nodes: nodes ?? [], edges: edges ?? [] }),
      );
      if (payloadSize > CanvasService.MAX_CANVAS_BYTES) {
        throw new BadRequestException(
          `Canvas data too large: ${(payloadSize / 1024 / 1024).toFixed(1)}MB (max 5MB)`,
        );
      }
    }
  }

  private mapToResponse(canvas: Canvas): CanvasResponseDto {
    const canvasSettings = canvas.settings ?? {};
    const showMinimap = typeof canvasSettings.showMinimap === 'boolean'
      ? canvasSettings.showMinimap
      : false;
    const settings = {
      ...canvasSettings,
      showMinimap,
    };

    return {
      id: canvas.id,
      name: canvas.name,
      description: canvas.description,
      ownerId: canvas.ownerId,
      folderId: canvas.folderId,
      nodes: canvas.nodes,
      edges: canvas.edges,
      viewport: canvas.viewport,
      settings,
      status: canvas.status,
      isPublic: canvas.isPublic,
      publicSlug: canvas.publicSlug,
      thumbnailUrl: canvas.thumbnailUrl,
      version: canvas.version,
      createdAt: canvas.createdAt,
      updatedAt: canvas.updatedAt,
      owner: canvas.owner
        ? {
            id: canvas.owner.id,
            name: canvas.owner.name,
            avatar: canvas.owner.avatar,
          }
        : undefined,
      folder: canvas.folder
        ? {
            id: canvas.folder.id,
            name: canvas.folder.name,
          }
        : null,
    };
  }

  // ============================================================================
  // Link Preview (OGP metadata fetch)
  // ============================================================================

  /**
   * Fetch OGP metadata for a URL.
   * Includes SSRF protection (private IP block) and 5s timeout.
   */
  async fetchLinkPreview(rawUrl: string): Promise<{
    url: string;
    title?: string | undefined;
    description?: string | undefined;
    image?: string | undefined;
    favicon?: string | undefined;
    siteName?: string | undefined;
    type?: string | undefined;
  }> {
    // 1. Validate URL scheme
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new BadRequestException('유효하지 않은 URL입니다.');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new BadRequestException('http 또는 https URL만 지원합니다.');
    }

    // 2. SSRF protection — resolve hostname and block private ranges
    await assertNotPrivateHost(parsed.hostname);

    // 3. Fetch HTML with timeout
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let html = '';
    try {
      const res = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; D-Sket-Canvas-Bot/1.0)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'ko,en;q=0.9',
        },
        redirect: 'follow',
      });
      if (!res.ok) {
        throw new BadRequestException(`URL 요청 실패: ${res.status}`);
      }
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('text/html')) {
        // Non-HTML resource (image, pdf, etc.) — return minimal preview
        return { url: rawUrl, type: contentType.split(';')[0] };
      }
      // Read up to 200KB to avoid memory issues
      const buf = await res.arrayBuffer();
      html = new TextDecoder().decode(buf.slice(0, 200_000));
    } catch (err: unknown) {
      if (err instanceof BadRequestException) throw err;
      const name = (err as { name?: string })?.name;
      if (name === 'AbortError') {
        throw new BusinessException(ErrorCode.URL_TIMEOUT, 'URL request timed out (5s)');
      }
      throw new BusinessException(ErrorCode.URL_UNREACHABLE, 'URL is unreachable');
    } finally {
      clearTimeout(timer);
    }

    // 4. Parse OGP meta tags
    const meta = (property: string): string | undefined => {
      const pattern = new RegExp(
        `<meta[^>]+(?:property|name)=["'](?:og:|twitter:)?${property}["'][^>]+content=["']([^"']+)["']`,
        'i',
      );
      const alt = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:|twitter:)?${property}["']`,
        'i',
      );
      return (html.match(pattern)?.[1] ?? html.match(alt)?.[1])?.trim();
    };

    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
    const faviconRel = html.match(
      /<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)["']/i,
    )?.[1];

    const favicon = faviconRel
      ? faviconRel.startsWith('http')
        ? faviconRel
        : `${parsed.origin}${faviconRel.startsWith('/') ? faviconRel : '/' + faviconRel}`
      : `${parsed.origin}/favicon.ico`;

    return {
      url: rawUrl,
      title: meta('title') ?? titleTag,
      description: meta('description'),
      image: meta('image'),
      favicon,
      siteName: meta('site_name'),
      type: meta('type'),
    };
  }
}
