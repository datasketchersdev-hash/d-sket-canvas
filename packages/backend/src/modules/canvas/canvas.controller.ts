import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiQuery,
  ApiExtraModels,
} from '@nestjs/swagger';
import { CanvasService } from './canvas.service';
import { HtmlExportService } from './html-export.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CanvasOwnerGuard } from './guards/canvas-owner.guard';
import { PermissionGuard } from '../permission/guards/permission.guard';
import { RequireCanvasPermission } from '../permission/decorators/require-permission.decorator';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { ProPlanGuard } from './guards/pro-plan.guard';
import { SharingService } from '../sharing/sharing.service';
import { TemplateService } from '../template/template.service';
import { TemplateResponseDto } from '../template/dto';
import { ShareViewerResponseDto } from '../sharing/dto';
import {
  CreateCanvasDto,
  ClaimGuestCanvasDto,
  UpdateCanvasDto,
  CanvasQueryDto,
  CanvasResponseDto,
  CanvasListDto,
  JsonCanvasExportDto,
  UpdateNodesDto,
  UpdateEdgesDto,
  NodeDto,
  EdgeDto,
  MoveCanvasToFolderDto,
  CopyCanvasDto,
  ReorderCanvasDto,
  LinkPreviewQueryDto,
  LinkPreviewResponseDto,
  CreateFromTemplateDto,
  SaveAsTemplateDto,
} from './dto';
import { CanvasNode, CanvasEdge } from '../../entities/canvas.entity';
import { SkipThrottle, Throttle } from '@nestjs/throttler';

/**
 * Canvas Controller
 *
 * Handles all canvas-related HTTP endpoints.
 * All routes require JWT authentication.
 */
@ApiTags('Canvas')
@ApiBearerAuth('JWT-auth')
@Controller('canvas')
@ApiExtraModels(NodeDto, EdgeDto, CanvasResponseDto, CanvasListDto, JsonCanvasExportDto)
export class CanvasController {
  constructor(
    private readonly canvasService: CanvasService,
    private readonly sharingService: SharingService,
    private readonly templateService: TemplateService,
    private readonly htmlExportService: HtmlExportService,
  ) {}

  /**
   * Create a new canvas
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new canvas',
    description:
      'Creates a new canvas for the authenticated user. Optionally accepts initial nodes and edges.',
  })
  @ApiBody({ type: CreateCanvasDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Canvas created successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - validation failed or invalid JSON Canvas format',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async create(
    @CurrentUser('id') userId: string,
    @Body() createCanvasDto: CreateCanvasDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.create(userId, createCanvasDto);
  }

  /**
   * Claim a browser-local guest canvas into the authenticated user's workspace.
   */
  @Post('claim')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Claim guest canvas',
    description:
      'Creates a user-owned canvas from the anonymous guest canvas stored in the browser.',
  })
  @ApiBody({ type: ClaimGuestCanvasDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Guest canvas claimed successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input or guest node limit exceeded',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async claimGuestCanvas(
    @CurrentUser('id') userId: string,
    @Body() claimGuestCanvasDto: ClaimGuestCanvasDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.claimGuestCanvas(userId, claimGuestCanvasDto);
  }

  /**
   * Get all canvases for the authenticated user
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get all canvases',
    description:
      'Returns a paginated list of canvases owned by the authenticated user. Supports filtering and sorting.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of canvases',
    type: CanvasListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query() query: CanvasQueryDto,
  ): Promise<CanvasListDto> {
    return this.canvasService.findAll(userId, query);
  }

  /**
   * Link preview — OGP metadata fetch (SSRF protected)
   * GET /api/v1/canvas/link-preview?url=https://...
   * NOTE: Must be defined BEFORE @Get(':id') to avoid route parameter collision
   */
  @Get('link-preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '링크 미리보기 (OGP)',
    description:
      'URL의 OGP 메타데이터(제목, 설명, 이미지 등)를 가져옵니다. SSRF 방지가 적용됩니다.',
  })
  @ApiQuery({ name: 'url', type: 'string', description: '미리볼 URL (http/https)', required: true })
  @ApiResponse({
    status: HttpStatus.OK,
    description: '미리보기 메타데이터',
    type: LinkPreviewResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: '유효하지 않은 URL 또는 접근 불가' })
  async getLinkPreview(@Query() query: LinkPreviewQueryDto): Promise<LinkPreviewResponseDto> {
    return this.canvasService.fetchLinkPreview(query.url);
  }

  /**
   * Get a single canvas by ID
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get canvas by ID',
    description: 'Returns a single canvas. User must be the owner or the canvas must be public.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Canvas details',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to access this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.findOne(id, userId);
  }

  /**
   * Update a canvas
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true }) // auto-save: 3~4s interval — exempt from global 60 req/min limit
  @Patch(':id')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update canvas',
    description: 'Updates a canvas. Only the owner can update. Supports partial updates.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: UpdateCanvasDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Canvas updated successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - validation failed',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() updateCanvasDto: UpdateCanvasDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.update(id, userId, updateCanvasDto, updateCanvasDto.expectedVersion);
  }

  /**
   * Delete a canvas (soft delete)
   */
  @Delete(':id')
  @UseGuards(CanvasOwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete canvas',
    description:
      'Soft deletes a canvas. Only the owner can delete. Canvas is marked as deleted but not removed from the database.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Canvas deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.canvasService.remove(id, userId);
  }

  /**
   * Duplicate a canvas
   */
  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Duplicate canvas',
    description:
      'Creates a copy of an existing canvas. User must be the owner or the canvas must be public. The copy will be owned by the requesting user.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID to duplicate',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Canvas duplicated successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to duplicate this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async duplicate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.duplicate(id, userId);
  }

  /**
   * Bulk update nodes on a canvas
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true }) // auto-save: frequent batch updates — exempt from global 60 req/min limit
  @Patch(':id/nodes')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update canvas nodes',
    description:
      'Bulk updates all nodes on a canvas. Replaces the entire nodes array. Validates nodes against JSON Canvas 1.0 spec. Automatically removes orphaned edges.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: UpdateNodesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Nodes updated successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - node validation failed',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async updateNodes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() updateNodesDto: UpdateNodesDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.updateNodes(id, userId, updateNodesDto.nodes as CanvasNode[], updateNodesDto.expectedVersion);
  }

  /**
   * Bulk update edges on a canvas
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true }) // auto-save: frequent batch updates — exempt from global 60 req/min limit
  @Patch(':id/edges')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update canvas edges',
    description:
      'Bulk updates all edges on a canvas. Replaces the entire edges array. Validates edges against JSON Canvas 1.0 spec and ensures all referenced nodes exist.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: UpdateEdgesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Edges updated successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input - edge validation failed or references non-existent nodes',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async updateEdges(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() updateEdgesDto: UpdateEdgesDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.updateEdges(id, userId, updateEdgesDto.edges as CanvasEdge[], updateEdgesDto.expectedVersion);
  }

  /**
   * Export canvas as JSON Canvas format
   */
  @Get(':id/export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Export canvas as JSON Canvas',
    description:
      'Exports the canvas in JSON Canvas 1.0 format. User must be the owner or the canvas must be public. This format is compatible with Obsidian Canvas.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'JSON Canvas format data',
    type: JsonCanvasExportDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to export this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async exportCanvas(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<JsonCanvasExportDto> {
    return this.canvasService.exportAsJsonCanvas(id, userId);
  }

  /**
   * Export canvas as standalone HTML with inline SVG
   */
  @Get(':id/export/html')
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiOperation({
    summary: 'Export canvas as standalone HTML',
    description:
      'Exports the canvas as a self-contained HTML file with inline SVG. ' +
      'Includes JetBrains Mono font, dark theme, and a 3-column summary card.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Canvas UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Self-contained HTML document' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Forbidden' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Canvas not found' })
  async exportCanvasHtml(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<string> {
    const canvas = await this.canvasService.findOne(id, userId);
    return this.htmlExportService.generate(canvas);
  }

  // ==================== Folder Operations ====================

  /**
   * Move canvas to a folder
   */
  @Post(':id/move-to-folder')
  @UseGuards(CanvasOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move canvas to folder',
    description:
      'Moves a canvas to a specified folder. Use null for folderId to move to root (no folder).',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: MoveCanvasToFolderDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Canvas moved successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas or folder not found',
  })
  async moveToFolder(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() moveDto: MoveCanvasToFolderDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.moveToFolder(id, moveDto.folderId ?? null, userId);
  }

  /**
   * Copy canvas to a folder
   */
  @Post(':id/copy')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Copy canvas',
    description:
      'Creates a copy of the canvas, optionally in a specified folder. User must be the owner or the canvas must be public.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID to copy',
  })
  @ApiBody({ type: CopyCanvasDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Canvas copied successfully',
    type: CanvasResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to copy this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async copyCanvas(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() copyDto: CopyCanvasDto,
  ): Promise<CanvasResponseDto> {
    return this.canvasService.copyToFolder(id, copyDto.folderId, copyDto.name, userId);
  }

  /**
   * Reorder canvas within folder
   */
  @Post(':id/reorder')
  @UseGuards(CanvasOwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Reorder canvas',
    description: 'Changes the sort order of a canvas within its current folder.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: ReorderCanvasDto })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Canvas reordered successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid position',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user is not the owner',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async reorderCanvas(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() reorderDto: ReorderCanvasDto,
  ): Promise<void> {
    await this.canvasService.reorderInFolder(id, reorderDto.newPosition, userId);
  }

  // ==================== Public Share Viewer ====================

  /**
   * GET /api/v1/canvas/share/:shareId
   * Public canvas viewer — no authentication required.
   * Returns full canvas data (nodes + edges) for the share link.
   *
   * @param shareId - Share link token
   * @returns Canvas data for the viewer
   * @throws 403 ForbiddenException if link is revoked or password-protected
   * @throws 410 GoneException if link has expired
   * @throws 404 NotFoundException if the token or canvas is unavailable
   */
  @Throttle({ default: { limit: 30, ttl: 60 } }) // #959: 30 req/min — prevent share link enumeration
  @Public()
  @Get('share/:shareId')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @ApiTags('Canvas')
  @ApiOperation({
    summary: 'Get shared canvas (public viewer)',
    description:
      'Returns canvas data for an unauthenticated viewer via share link token. ' +
      'No JWT required. 403 if revoked, 410 if expired.',
  })
  @ApiParam({ name: 'shareId', description: 'Share link token', type: 'string' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Canvas data', type: ShareViewerResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Share link not found' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Link revoked or password-protected' })
  @ApiResponse({ status: 410, description: 'Link expired (HTTP 410 Gone)' })
  async getSharedCanvas(@Param('shareId') shareId: string): Promise<ShareViewerResponseDto> {
    return this.sharingService.getShareViewer(shareId);
  }

  // ============================================================================
  // Phase 3-B: Template Integration Endpoints
  // ============================================================================

  /**
   * Create a new canvas from a template.
   * POST /api/v1/canvas/from-template/:templateId
   */
  @Post('from-template/:templateId')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create canvas from template',
    description:
      'Creates a new canvas pre-populated with the template content. ' +
      'Returns the newly created canvas data.',
  })
  @ApiParam({ name: 'templateId', type: 'string', format: 'uuid', description: 'Template UUID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'New canvas name (optional, defaults to template name)',
        },
        workspaceId: {
          type: 'string',
          format: 'uuid',
          description: 'Workspace to create canvas in (optional)',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Canvas created from template',
    type: CanvasResponseDto,
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Template not found' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Premium template requires Pro subscription',
  })
  async createFromTemplate(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @CurrentUser('id') userId: string,
    @Body() body: CreateFromTemplateDto,
  ): Promise<CanvasResponseDto> {
    const { name, canvasData } = await this.templateService.getTemplateCanvasData(
      templateId,
      userId,
    );
    return this.canvasService.create(userId, {
      name: body.name ?? name,
      nodes: canvasData.nodes as unknown as NodeDto[],
      edges: canvasData.edges as unknown as EdgeDto[],
    });
  }

  /**
   * Save a canvas as a reusable template (Pro feature).
   * POST /api/v1/canvas/:id/save-as-template
   */
  @Post(':id/save-as-template')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(CanvasOwnerGuard, ProPlanGuard)
  @ApiOperation({
    summary: 'Save canvas as template (Pro)',
    description:
      'Creates a reusable template from the canvas content. ' +
      'Requires Pro subscription. Canvas owner only.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Canvas UUID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'category'],
      properties: {
        name: { type: 'string', description: 'Template name' },
        category: {
          type: 'string',
          description: 'Template category (e.g. meeting, okr, brainstorm)',
        },
        description: { type: 'string', description: 'Template description (optional)' },
        isPublic: {
          type: 'boolean',
          description: 'Make template publicly available (default: false)',
        },
        tags: { type: 'array', items: { type: 'string' }, description: 'Template tags (optional)' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Template created',
    type: TemplateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Pro subscription required or not canvas owner',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Canvas not found' })
  async saveAsTemplate(
    @Param('id', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
    @Body() body: SaveAsTemplateDto,
  ): Promise<TemplateResponseDto> {
    return this.templateService.createTemplate(userId, {
      canvasId,
      name: body.name,
      category: body.category,
      description: body.description,
      isPublic: body.isPublic ?? false,
      tags: body.tags,
    });
  }
}
