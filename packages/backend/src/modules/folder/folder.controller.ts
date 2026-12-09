import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiExtraModels,
} from '@nestjs/swagger';
import { FolderService } from './folder.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User, WorkspaceMemberRole } from '../../entities';
import { RequireWorkspacePermission, PermissionGuard } from '../permission';
import {
  CreateFolderDto,
  FolderResponseDto,
  FolderTreeNodeDto,
  FolderDetailResponseDto,
  FolderPathResponseDto,
  FolderBreadcrumbDto,
  CanvasSummaryDto,
  FolderTreeQueryDto,
  FolderSearchQueryDto,
  FolderChildrenQueryDto,
} from './dto';

/**
 * Folder Controller
 *
 * Handles workspace-scoped folder endpoints:
 * - POST /workspaces/:workspaceId/folders
 * - GET  /workspaces/:workspaceId/folders
 * - GET  /workspaces/:workspaceId/folders/search
 * - GET  /workspaces/:workspaceId/folders/root
 *
 * See also:
 * - FolderItemController       — GET/PATCH/DELETE /folders/:id
 * - FolderTreeController       — GET /folders/:id/children|ancestors|descendants|path
 * - FolderOperationsController — POST /folders/:id/move|reorder
 */
@ApiTags('Folders')
@ApiBearerAuth('JWT-auth')
@Controller()
@ApiExtraModels(
  FolderResponseDto,
  FolderDetailResponseDto,
  FolderTreeNodeDto,
  FolderPathResponseDto,
  FolderBreadcrumbDto,
  CanvasSummaryDto,
)
export class FolderController {
  constructor(private readonly folderService: FolderService) {}

  @Post('workspaces/:workspaceId/folders')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.MEMBER, 'workspaceId')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new folder',
    description:
      'Creates a new folder in the specified workspace. Requires workspace member access.',
  })
  @ApiParam({ name: 'workspaceId', type: 'string', format: 'uuid', description: 'Workspace UUID' })
  @ApiBody({ type: CreateFolderDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Folder created successfully',
    type: FolderResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid input - validation failed' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have workspace access',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Folder with same name already exists in location',
  })
  async createFolder(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() createFolderDto: CreateFolderDto,
    @CurrentUser() user: User,
  ): Promise<FolderResponseDto> {
    return this.folderService.create(workspaceId, createFolderDto, user.id);
  }

  @Get('workspaces/:workspaceId/folders')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST, 'workspaceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder tree',
    description: 'Returns the complete folder tree for a workspace with optional depth limit.',
  })
  @ApiParam({ name: 'workspaceId', type: 'string', format: 'uuid', description: 'Workspace UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Folder tree retrieved successfully',
    type: [FolderTreeNodeDto],
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have workspace access',
  })
  async getFolderTree(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: FolderTreeQueryDto,
  ): Promise<FolderTreeNodeDto[]> {
    return this.folderService.getTree(workspaceId, query);
  }

  @Get('workspaces/:workspaceId/folders/search')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST, 'workspaceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Search folders',
    description: 'Search folders by name within a workspace.',
  })
  @ApiParam({ name: 'workspaceId', type: 'string', format: 'uuid', description: 'Workspace UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Search results',
    schema: {
      type: 'object',
      properties: {
        items: { type: 'array', items: { $ref: '#/components/schemas/FolderResponseDto' } },
        total: { type: 'number' },
        page: { type: 'number' },
        limit: { type: 'number' },
        totalPages: { type: 'number' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have workspace access',
  })
  async searchFolders(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: FolderSearchQueryDto,
  ): Promise<{
    items: FolderResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    return this.folderService.search(workspaceId, query);
  }

  @Get('workspaces/:workspaceId/folders/root')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST, 'workspaceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get root items',
    description: 'Returns folders and canvases at the root level of a workspace.',
  })
  @ApiParam({ name: 'workspaceId', type: 'string', format: 'uuid', description: 'Workspace UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Root items retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        folders: { type: 'array', items: { $ref: '#/components/schemas/FolderResponseDto' } },
        canvases: { type: 'array', items: { $ref: '#/components/schemas/CanvasSummaryDto' } },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have workspace access',
  })
  async getRootItems(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: FolderChildrenQueryDto,
  ): Promise<{ folders: FolderResponseDto[]; canvases: CanvasSummaryDto[] }> {
    return this.folderService.getRootItems(workspaceId, query);
  }
}
