import {
  Controller,
  Get,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { FolderService } from './folder.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FolderOwnerGuard } from './guards/folder-owner.guard';
import {
  FolderResponseDto,
  FolderPathResponseDto,
  FolderBreadcrumbDto,
  CanvasSummaryDto,
  FolderChildrenQueryDto,
} from './dto';

/**
 * Folder Tree Controller
 *
 * Handles tree navigation endpoints:
 * - GET /folders/:id/children
 * - GET /folders/:id/ancestors
 * - GET /folders/:id/descendants
 * - GET /folders/:id/path
 */
@ApiTags('Folders')
@ApiBearerAuth('JWT-auth')
@Controller('folders')
export class FolderTreeController {
  constructor(private readonly folderService: FolderService) {}

  @Get(':id/children')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder children',
    description: 'Returns child folders and canvases within a folder.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Folder children',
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
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async getFolderChildren(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: FolderChildrenQueryDto,
  ): Promise<{ folders: FolderResponseDto[]; canvases: CanvasSummaryDto[] }> {
    return this.folderService.getChildren(id, query);
  }

  @Get(':id/ancestors')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder ancestors',
    description: 'Returns the ancestor folders for breadcrumb navigation.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Ancestor folders',
    type: [FolderBreadcrumbDto],
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async getFolderAncestors(@Param('id', ParseUUIDPipe) id: string): Promise<FolderBreadcrumbDto[]> {
    return this.folderService.getAncestors(id);
  }

  @Get(':id/descendants')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder descendants',
    description: 'Returns all descendant folders (nested at any depth).',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Descendant folders',
    type: [FolderResponseDto],
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async getFolderDescendants(@Param('id', ParseUUIDPipe) id: string): Promise<FolderResponseDto[]> {
    return this.folderService.getDescendants(id);
  }

  @Get(':id/path')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder path',
    description: 'Returns the full path of a folder as a string and segments.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Folder path', type: FolderPathResponseDto })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async getFolderPath(@Param('id', ParseUUIDPipe) id: string): Promise<FolderPathResponseDto> {
    return this.folderService.getPath(id);
  }
}
