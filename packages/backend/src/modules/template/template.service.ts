import { Injectable, Logger, Inject } from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../common/errors';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasTemplate, TemplateCanvasData } from '../../entities/canvas-template.entity';
import { User } from '../../entities/user.entity';
import {
  TEMPLATE_CANVAS_TEMPLATE_REPOSITORY,
  TEMPLATE_CANVAS_REPOSITORY,
  TEMPLATE_USER_REPOSITORY,
  TEMPLATE_SUBSCRIPTION_REPOSITORY,
  ITemplateCanvasTemplateRepository,
  ITemplateCanvasRepository,
  ITemplateUserRepository,
  ITemplateSubscriptionRepository,
} from './repositories';
import {
  CreateTemplateDto,
  UpdateTemplateDto,
  TemplateQueryDto,
  TemplateResponseDto,
  TemplateListDto,
  TemplateListItemDto,
  UseTemplateResultDto,
  TemplateCategoriesResponseDto,
} from './dto';
import { CacheService } from '../../common/cache';
import { CacheKey, CACHE_TTL, CACHE_NAMESPACES } from '../../common/config/cache.config';

/**
 * Template Service
 *
 * Handles canvas template operations including:
 * - Creating templates from canvases
 * - Listing and searching templates
 * - Applying templates to canvases
 * - Template management
 */
@Injectable()
export class TemplateService {
  private readonly logger = new Logger(TemplateService.name);
  private readonly CACHE_TTL_TEMPLATE_LIST = 3600; // 1 hour

  constructor(
    @Inject(TEMPLATE_CANVAS_TEMPLATE_REPOSITORY)
    private readonly templateRepository: ITemplateCanvasTemplateRepository,
    @Inject(TEMPLATE_CANVAS_REPOSITORY)
    private readonly canvasRepository: ITemplateCanvasRepository,
    @Inject(TEMPLATE_USER_REPOSITORY)
    private readonly userRepository: ITemplateUserRepository,
    @Inject(TEMPLATE_SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ITemplateSubscriptionRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Create a template from an existing canvas
   * @param userId - User ID creating the template
   * @param dto - Template creation data
   * @returns Created template
   */
  async createTemplate(userId: string, dto: CreateTemplateDto): Promise<TemplateResponseDto> {
    this.logger.debug(`Creating template from canvas ${dto.canvasId}`);

    // Get the source canvas
    const canvas = await this.canvasRepository.findOne({
      where: { id: dto.canvasId },
    });

    if (!canvas) {
      throw new BusinessException(
        ErrorCode.CANVAS_NOT_FOUND,
        `Canvas "${dto.canvasId}" not found`,
        404,
      );
    }

    // Check permission - only owner can create template from canvas
    if (canvas.ownerId !== userId && !canvas.isPublic) {
      throw new BusinessException(
        ErrorCode.CANVAS_ACCESS_DENIED,
        'You do not have permission to create a template from this canvas',
        403,
      );
    }

    // Create template canvas data
    const canvasData: TemplateCanvasData = {
      nodes: canvas.nodes,
      edges: canvas.edges,
      viewport: canvas.viewport,
      settings: canvas.settings,
    };

    // Create template
    const saved = await this.templateRepository.create({
      name: dto.name,
      description: dto.description || null,
      category: dto.category,
      canvasData,
      isPublic: dto.isPublic ?? false,
      isOfficial: false,
      usageCount: 0,
      createdBy: userId,
      workspaceId: dto.workspaceId || null,
      tags: dto.tags || null,
    });
    this.logger.log(`Template created: ${saved.id} from canvas ${dto.canvasId}`);

    // Invalidate template list cache
    await this.invalidateTemplateCache(saved.id, dto.category);

    // Load creator for response
    const creator = await this.userRepository.findOne({
      where: { id: userId },
      select: { id: true, name: true, avatar: true },
    });

    return this.mapToResponse(saved, creator || undefined);
  }

  /**
   * Get templates with filtering and pagination
   * @param query - Query parameters
   * @param userId - Current user ID
   * @returns Paginated template list
   */
  async getTemplates(query: TemplateQueryDto, userId: string): Promise<TemplateListDto> {
    this.logger.debug('Getting templates with query', query);

    const {
      page = 1,
      limit = 20,
      category,
      search,
      isPublic,
      isOfficial,
      workspaceId: _workspaceId,
      createdBy: _createdBy,
      tags: _tags,
      sortBy = 'createdAt',
      sortOrder = 'DESC',
    } = query;

    // Cache key includes all query parameters
    const cacheKey = `${CacheKey.template.list(category)}:${page}:${limit}:${sortBy}:${sortOrder}:${search || 'all'}:${isPublic}:${isOfficial}:${userId}`;
    const ttl = CACHE_TTL[CACHE_NAMESPACES.TEMPLATE_LIST];

    return this.cacheService.getOrSet(
      cacheKey,
      async () => this.fetchTemplates(query, userId),
      ttl,
    );
  }

  /**
   * Internal method to fetch templates
   */
  private async fetchTemplates(query: TemplateQueryDto, userId: string): Promise<TemplateListDto> {
    const { page = 1, limit = 20 } = query;

    const [templates, total] = await this.templateRepository.findWithFilters(query, userId);

    const items: TemplateListItemDto[] = templates.map(t => this.mapToListItem(t));

    const totalPages = Math.ceil(total / limit);

    return {
      items,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Get a single template by ID (with caching)
   * @param id - Template ID
   * @param userId - Current user ID
   * @returns Template details
   */
  async getTemplate(id: string, userId: string): Promise<TemplateResponseDto> {
    this.logger.debug(`Getting template ${id}`);

    const cacheKey = CacheKey.template.byId(id);
    const ttl = CACHE_TTL[CACHE_NAMESPACES.TEMPLATE];

    const template = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const tpl = await this.templateRepository.findOne({
          where: { id },
          relations: ['creator'],
        });
        return tpl;
      },
      ttl,
    );

    if (!template || template.deletedAt) {
      throw new BusinessException(ErrorCode.TEMPLATE_NOT_FOUND, `Template "${id}" not found`, 404);
    }

    // Check access - user can see their own, public, or workspace templates
    const canAccess = template.createdBy === userId || template.isPublic;
    // PHASE3: Add workspace-level template access (workspace members can view workspace templates)

    if (!canAccess) {
      throw new BusinessException(ErrorCode.TEMPLATE_NOT_FOUND, `Template "${id}" not found`, 404);
    }

    return this.mapToResponse(template, template.creator);
  }

  /**
   * Apply a template to a canvas
   * @param templateId - Template ID
   * @param targetCanvasId - Target canvas ID
   * @param userId - User ID
   * @returns Use template result
   */
  /**
   * Get raw canvas data from a template (for creating a new canvas from template).
   * Phase 3-B: Used by POST /canvas/from-template/:templateId
   *
   * isPremium 템플릿 → Free 유저 접근 시 403.
   * (AiUsageCapGuard와 동일한 createQueryBuilder 패턴)
   */
  async getTemplateCanvasData(
    templateId: string,
    userId: string,
  ): Promise<{ name: string; canvasData: TemplateCanvasData }> {
    const template = await this.templateRepository.findOne({
      where: { id: templateId },
    });

    if (!template || template.deletedAt) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_NOT_FOUND,
        `Template "${templateId}" not found`,
        404,
      );
    }

    const canAccess = template.isPublic || template.createdBy === userId;
    if (!canAccess) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_NOT_FOUND,
        `Template "${templateId}" not found`,
        404,
      );
    }

    // #536: isPremium 템플릿 → Pro 이상 구독 확인.
    // getUserPlanType은 DB를 별도로 조회한다. 극히 드물게 구독 만료가 이 두 쿼리
    // 사이에 발생할 수 있지만(read-only race), 템플릿 데이터는 변경되지 않으므로
    // 허용 가능한 범위의 일관성 창이다.
    // getUserPlanType 내부 오류 시 'free'로 기본값 처리 → 접근 거부(보수적 fail-safe).
    if (template.isPremium) {
      const planType = await this.getUserPlanType(userId);
      if (planType === 'free') {
        throw new BusinessException(ErrorCode.PRO_PLAN_REQUIRED, 'Pro plan required', 403);
      }
    }

    return { name: template.name, canvasData: template.canvasData };
  }

  /**
   * userId → 활성 구독 플랜 타입 반환.
   * createQueryBuilder 패턴 (AiUsageCapGuard와 동일).
   */
  private async getUserPlanType(userId: string): Promise<string> {
    try {
      const subscriptionWithPlan = await this.subscriptionRepository.findActiveWithPlan(userId);
      return subscriptionWithPlan?.plan?.type ?? 'free';
    } catch (error) {
      this.logger.error(
        `getUserPlanType failed for user ${userId}: ${error instanceof Error ? error.message : error}. Defaulting to 'free'.`,
      );
      return 'free';
    }
  }

  async useTemplate(
    templateId: string,
    targetCanvasId: string,
    userId: string,
  ): Promise<UseTemplateResultDto> {
    this.logger.debug(`Applying template ${templateId} to canvas ${targetCanvasId}`);

    // Get template
    const template = await this.templateRepository.findOne({
      where: { id: templateId },
    });

    if (!template || template.deletedAt) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_NOT_FOUND,
        `Template "${templateId}" not found`,
        404,
      );
    }

    // Check template access
    const canUse = template.createdBy === userId || template.isPublic;
    if (!canUse) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_NOT_FOUND,
        `Template "${templateId}" not found`,
        404,
      );
    }

    // Get target canvas
    const canvas = await this.canvasRepository.findOne({
      where: { id: targetCanvasId },
    });

    if (!canvas) {
      throw new BusinessException(
        ErrorCode.CANVAS_NOT_FOUND,
        `Canvas "${targetCanvasId}" not found`,
        404,
      );
    }

    // Check canvas ownership
    if (canvas.ownerId !== userId) {
      throw new BusinessException(
        ErrorCode.CANVAS_ACCESS_DENIED,
        'You do not have permission to modify this canvas',
        403,
      );
    }

    // #529: Wrap canvas save + usage increment in a single transaction to prevent
    // partial state (canvas updated but usage count not incremented, or vice versa).
    await this.dataSource.transaction(async manager => {
      // Apply template data to canvas
      canvas.nodes = template.canvasData.nodes;
      canvas.edges = template.canvasData.edges;
      canvas.viewport = template.canvasData.viewport;
      if (template.canvasData.settings) {
        canvas.settings = { ...canvas.settings, ...template.canvasData.settings };
      }
      canvas.version += 1;
      await manager.save(Canvas, canvas);

      // Increment template usage count atomically in the same transaction
      await manager.increment(CanvasTemplate, { id: templateId }, 'usageCount', 1);
    });

    this.logger.log(`Template ${templateId} applied to canvas ${targetCanvasId}`);

    return {
      success: true,
      canvasId: targetCanvasId,
      nodesApplied: template.canvasData.nodes.length,
      edgesApplied: template.canvasData.edges.length,
      templateId,
    };
  }

  /**
   * Update a template
   * @param id - Template ID
   * @param userId - User ID
   * @param dto - Update data
   * @returns Updated template
   */
  async updateTemplate(
    id: string,
    userId: string,
    dto: UpdateTemplateDto,
  ): Promise<TemplateResponseDto> {
    this.logger.debug(`Updating template ${id}`);

    const template = await this.templateRepository.findOne({
      where: { id },
      relations: ['creator'],
    });

    if (!template || template.deletedAt) {
      throw new BusinessException(ErrorCode.TEMPLATE_NOT_FOUND, `Template "${id}" not found`, 404);
    }

    // Only creator can update
    if (template.createdBy !== userId) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_ACCESS_DENIED,
        'You do not have permission to update this template',
        403,
      );
    }

    // Update fields
    if (dto.name !== undefined) template.name = dto.name;
    if (dto.description !== undefined) template.description = dto.description;
    if (dto.category !== undefined) template.category = dto.category;
    if (dto.isPublic !== undefined) template.isPublic = dto.isPublic;
    if (dto.tags !== undefined) template.tags = dto.tags;

    const saved = await this.templateRepository.save(template);
    this.logger.log(`Template updated: ${id}`);

    return this.mapToResponse(saved, template.creator);
  }

  /**
   * Soft delete a template
   * @param id - Template ID
   * @param userId - User ID
   */
  async deleteTemplate(id: string, userId: string): Promise<void> {
    this.logger.debug(`Deleting template ${id}`);

    const template = await this.templateRepository.findOne({
      where: { id },
    });

    if (!template || template.deletedAt) {
      throw new BusinessException(ErrorCode.TEMPLATE_NOT_FOUND, `Template "${id}" not found`, 404);
    }

    // Only creator can delete
    if (template.createdBy !== userId) {
      throw new BusinessException(
        ErrorCode.TEMPLATE_ACCESS_DENIED,
        'You do not have permission to delete this template',
        403,
      );
    }

    // Soft delete
    template.deletedAt = new Date();
    await this.templateRepository.save(template);

    this.logger.log(`Template soft deleted: ${id}`);
  }

  /**
   * Get available template categories
   * @param userId - User ID
   * @returns List of categories with counts
   */
  async getCategories(userId: string): Promise<TemplateCategoriesResponseDto> {
    this.logger.debug('Getting template categories');

    const categories = await this.templateRepository.getCategoryCounts(userId);

    return {
      categories: categories.map(c => ({
        name: c.name,
        count: parseInt(c.count, 10),
      })),
    };
  }

  /**
   * Increment template usage count
   * @param id - Template ID
   */
  async incrementUsage(id: string): Promise<void> {
    await this.templateRepository.incrementUsage(id);
  }

  // ==================== Private Methods ====================

  private mapToResponse(template: CanvasTemplate, creator?: User): TemplateResponseDto {
    return {
      id: template.id,
      name: template.name,
      description: template.description || undefined,
      category: template.category,
      thumbnailUrl: template.thumbnailUrl || undefined,
      isPublic: template.isPublic,
      isOfficial: template.isOfficial,
      isPremium: template.isPremium,
      usageCount: template.usageCount,
      tags: template.tags || undefined,
      nodeCount: template.canvasData.nodes.length,
      edgeCount: template.canvasData.edges.length,
      workspaceId: template.workspaceId || undefined,
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
      creator: creator
        ? {
            id: creator.id,
            name: creator.name,
            avatar: creator.avatar || undefined,
          }
        : undefined,
    };
  }

  private mapToListItem(template: CanvasTemplate): TemplateListItemDto {
    return {
      id: template.id,
      name: template.name,
      description: template.description
        ? template.description.slice(0, 200) + (template.description.length > 200 ? '...' : '')
        : undefined,
      category: template.category,
      thumbnailUrl: template.thumbnailUrl || undefined,
      isPublic: template.isPublic,
      isOfficial: template.isOfficial,
      isPremium: template.isPremium,
      usageCount: template.usageCount,
      tags: template.tags || undefined,
      createdAt: template.createdAt,
      creator: template.creator
        ? {
            id: template.creator.id,
            name: template.creator.name,
            avatar: template.creator.avatar || undefined,
          }
        : undefined,
    };
  }

  /**
   * Invalidate template cache
   * @param templateId - Template ID
   * @param category - Template category
   */
  private async invalidateTemplateCache(templateId?: string, category?: string): Promise<void> {
    const promises: Promise<void | number>[] = [];

    if (templateId) {
      promises.push(this.cacheService.del(CacheKey.template.byId(templateId)));
    }

    // Invalidate all list caches (they contain query parameters)
    promises.push(this.cacheService.delByPattern(`${CACHE_NAMESPACES.TEMPLATE_LIST}:*`));

    if (category) {
      promises.push(this.cacheService.del(CacheKey.template.list(category)));
    }

    await Promise.all(promises);
  }
}
