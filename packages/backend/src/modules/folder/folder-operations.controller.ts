import {
  Controller,
  Post,
  Body,
  Param,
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
} from '@nestjs/swagger';
import { FolderService } from './folder.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FolderOwnerGuard } from './guards/folder-owner.guard';
import { MoveFolderDto, ReorderFolderDto, FolderResponseDto } from './dto';

/**
 * Folder Operations Controller
 *
 * Handles move and reorder endpoints:
 * - POST /folders/:id/move
 * - POST /folders/:id/reorder
 */
@ApiTags('Folders')
@ApiBearerAuth('JWT-auth')
@Controller('folders')
export class FolderOperationsController {
  constructor(private readonly folderService: FolderService) {}

  @Post(':id/move')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move folder',
    description:
      'Moves a folder to a new parent folder. Use null for targetParentId to move to root.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiBody({ type: MoveFolderDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Folder moved successfully',
    type: FolderResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid move - circular reference or same workspace required',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Folder with same name already exists in target location',
  })
  async moveFolder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() moveFolderDto: MoveFolderDto,
  ): Promise<FolderResponseDto> {
    return this.folderService.move(id, moveFolderDto);
  }

  @Post(':id/reorder')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Reorder folder',
    description: 'Changes the sort order of a folder within its parent.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiBody({ type: ReorderFolderDto })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Folder reordered successfully' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid position' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async reorderFolder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() reorderFolderDto: ReorderFolderDto,
  ): Promise<void> {
    await this.folderService.reorder(id, reorderFolderDto.newPosition ?? 0);
  }
}
