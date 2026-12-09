/**
 * History Controller
 *
 * REST API endpoints for canvas history management.
 * Provides access to version history, snapshots, restore, undo/redo, and diff.
 */

import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  ParseUUIDPipe,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { HistoryService } from './history.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  HistoryQueryDto,
  HistoryListDto,
  CanvasSnapshotDto,
  RestoreResultDto,
  UndoResultDto,
  RedoResultDto,
  DiffResultDto,
} from './dto/history';

/**
 * History Controller
 *
 * Manages canvas history including:
 * - Browsing version history
 * - Retrieving snapshots at specific versions
 * - Restoring to previous versions
 * - Undo/Redo operations
 * - Diff between versions
 */
@ApiTags('Canvas History')
@ApiBearerAuth('JWT-auth')
@Controller('canvas/:canvasId/history')
@UseGuards(JwtAuthGuard)
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  /**
   * Get canvas history with pagination
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get canvas history',
    description:
      'Returns a paginated list of history entries for the canvas. Supports filtering by user and date range.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page (default: 20, max: 100)',
  })
  @ApiQuery({
    name: 'userId',
    required: false,
    type: String,
    description: 'Filter by user ID who made the changes',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    type: String,
    description: 'Filter changes from this date (ISO 8601)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    type: String,
    description: 'Filter changes until this date (ISO 8601)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Paginated list of history entries',
    type: HistoryListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have access to this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async getHistory(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Query() query: HistoryQueryDto,
    @CurrentUser('id') userId: string,
  ): Promise<HistoryListDto> {
    return this.historyService.getHistory(canvasId, userId, query);
  }

  /**
   * Get canvas snapshot at a specific version
   */
  @Get('snapshot/:version')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get canvas snapshot at version',
    description: 'Returns the complete canvas state at a specific version in history.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiParam({
    name: 'version',
    type: 'number',
    description: 'Version number to retrieve',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Canvas snapshot at the specified version',
    type: CanvasSnapshotDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have access to this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas or version not found',
  })
  async getSnapshot(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('version', ParseIntPipe) version: number,
    @CurrentUser('id') userId: string,
  ): Promise<CanvasSnapshotDto> {
    return this.historyService.getSnapshot(canvasId, version, userId);
  }

  /**
   * Restore canvas to a specific version
   */
  @Post('restore/:version')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restore canvas to version',
    description:
      'Restores the canvas to a previous version. Creates a new version with the restored state. This will clear undo/redo history for all users.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiParam({
    name: 'version',
    type: 'number',
    description: 'Version number to restore to',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Canvas restored successfully',
    type: RestoreResultDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to modify this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas or version not found',
  })
  async restoreToVersion(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('version', ParseIntPipe) version: number,
    @CurrentUser('id') userId: string,
  ): Promise<RestoreResultDto> {
    return this.historyService.restoreToVersion(canvasId, version, userId);
  }

  /**
   * Undo last operation
   */
  @Post('undo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Undo last operation',
    description:
      'Undoes the last operation performed by this user on the canvas. Each user maintains their own undo stack.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Undo result',
    type: UndoResultDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to modify this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async undo(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
  ): Promise<UndoResultDto> {
    return this.historyService.undo(canvasId, userId);
  }

  /**
   * Redo last undone operation
   */
  @Post('redo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Redo last undone operation',
    description:
      'Redoes the last undone operation by this user on the canvas. Each user maintains their own redo stack.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Redo result',
    type: RedoResultDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to modify this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async redo(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
  ): Promise<RedoResultDto> {
    return this.historyService.redo(canvasId, userId);
  }

  /**
   * Get diff between two versions
   */
  @Get('diff/:fromVersion/:toVersion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get diff between versions',
    description:
      'Returns the differences between two canvas versions, including added, removed, and modified nodes and edges.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiParam({
    name: 'fromVersion',
    type: 'number',
    description: 'Starting version for comparison',
  })
  @ApiParam({
    name: 'toVersion',
    type: 'number',
    description: 'Ending version for comparison',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Diff between the two versions',
    type: DiffResultDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid version range - fromVersion must be less than toVersion',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have access to this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas or version not found',
  })
  async getDiff(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('fromVersion', ParseIntPipe) fromVersion: number,
    @Param('toVersion', ParseIntPipe) toVersion: number,
    @CurrentUser('id') userId: string,
  ): Promise<DiffResultDto> {
    return this.historyService.getDiff(canvasId, fromVersion, toVersion, userId);
  }

  /**
   * Create a manual snapshot (for admin/backup purposes)
   */
  @Post('snapshot')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create manual snapshot',
    description:
      'Creates a manual snapshot of the current canvas state. Useful for backup purposes before major changes.',
  })
  @ApiParam({
    name: 'canvasId',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Snapshot created successfully',
    type: CanvasSnapshotDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - user does not have permission to modify this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found',
  })
  async createSnapshot(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CanvasSnapshotDto> {
    const history = await this.historyService.createSnapshot(canvasId, userId);

    return {
      version: history.version,
      name: history.snapshot.name,
      description: history.snapshot.description,
      nodes: history.snapshot.nodes,
      edges: history.snapshot.edges,
      viewport: history.snapshot.viewport,
      settings: history.snapshot.settings,
      createdAt: history.createdAt.toISOString(),
      changedBy: history.changedBy,
      changedByName: null,
    };
  }
}
