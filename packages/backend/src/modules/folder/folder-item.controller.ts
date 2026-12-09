import {
  Controller,
  Get,
  Patch,
  Delete,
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
import { UpdateFolderDto, FolderResponseDto } from './dto';

/**
 * Folder Item Controller
 *
 * Handles folder-specific CRUD endpoints:
 * - GET /folders/:id
 * - PATCH /folders/:id
 * - DELETE /folders/:id
 * - DELETE /folders/:id/permanent
 */
@ApiTags('Folders')
@ApiBearerAuth('JWT-auth')
@Controller('folders')
export class FolderItemController {
  constructor(private readonly folderService: FolderService) {}

  @Get(':id')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get folder by ID',
    description: 'Returns detailed information about a specific folder.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Folder details', type: FolderResponseDto })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async getFolder(@Param('id', ParseUUIDPipe) id: string): Promise<FolderResponseDto> {
    return this.folderService.findById(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update folder',
    description: 'Updates a folder. Supports partial updates.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiBody({ type: UpdateFolderDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Folder updated successfully',
    type: FolderResponseDto,
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid input - validation failed' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Folder with same name already exists in location',
  })
  async updateFolder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateFolderDto: UpdateFolderDto,
  ): Promise<FolderResponseDto> {
    return this.folderService.update(id, updateFolderDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete folder (soft)',
    description:
      'Soft deletes a folder. Child folders and canvases are moved to the parent folder.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Folder deleted successfully' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async deleteFolder(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.folderService.delete(id);
  }

  @Delete(':id/permanent')
  @UseGuards(JwtAuthGuard, FolderOwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete folder (permanent)',
    description:
      'Permanently deletes a folder and all its contents including child folders and canvases.',
  })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Folder UUID' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Folder permanently deleted' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Folder not found' })
  async hardDeleteFolder(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.folderService.hardDelete(id);
  }
}
