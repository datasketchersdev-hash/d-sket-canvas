import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SharingService } from './sharing.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { User, CanvasPermissionRole } from '../../entities';
import { RequireCanvasPermission, PermissionGuard } from '../permission';
import {
  CreateShareLinkDto,
  ShareLinkResponseDto,
  VerifyShareLinkPasswordDto,
  AccessShareLinkResponseDto,
  AddCanvasPermissionDto,
  UpdateCanvasPermissionDto,
  CanvasPermissionResponseDto,
  CanvasPermissionsListResponseDto,
} from './dto';

/**
 * Sharing Controller
 *
 * Handles share links and canvas permission endpoints.
 */
@ApiTags('Sharing')
@Controller()
export class SharingController {
  constructor(private readonly sharingService: SharingService) {}

  // ==================== Share Links ====================

  @Post('canvas/:canvasId/share-links')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR, 'canvasId')
  @ApiOperation({ summary: 'Create a share link for canvas' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({
    status: 201,
    description: 'Share link created successfully',
    type: ShareLinkResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Canvas not found' })
  async createShareLink(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Body() createDto: CreateShareLinkDto,
    @CurrentUser() user: User,
  ): Promise<{ link: ShareLinkResponseDto }> {
    const link = await this.sharingService.createShareLink(canvasId, createDto, user.id);
    return { link };
  }

  @Get('canvas/:canvasId/share-links')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR, 'canvasId')
  @ApiOperation({ summary: 'List share links for canvas' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({
    status: 200,
    description: 'List of share links',
    type: [ShareLinkResponseDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Canvas not found' })
  async listShareLinks(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser() user: User,
  ): Promise<{ links: ShareLinkResponseDto[] }> {
    const links = await this.sharingService.listShareLinks(canvasId, user.id);
    return { links };
  }

  @Delete('canvas/:canvasId/share-links/:linkId')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR, 'canvasId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a share link' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiParam({ name: 'linkId', description: 'Share link ID' })
  @ApiResponse({ status: 204, description: 'Share link revoked successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Share link not found' })
  async revokeShareLink(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.sharingService.revokeShareLink(canvasId, linkId, user.id);
  }

  @Post('share/:token')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60 } }) // #959: 30 req/min per IP — prevent share link enumeration
  @ApiOperation({ summary: 'Access canvas via share link' })
  @ApiParam({ name: 'token', description: 'Share link token' })
  @ApiResponse({
    status: 200,
    description: 'Share link access response',
    type: AccessShareLinkResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Share link not found or expired' })
  async accessShareLink(@Param('token') token: string): Promise<AccessShareLinkResponseDto> {
    return this.sharingService.accessShareLink(token);
  }

  @Post('share/:token/verify')
  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60 } }) // 5 req/min per IP — prevent brute-force of share link passwords
  @ApiOperation({ summary: 'Verify password for protected share link' })
  @ApiParam({ name: 'token', description: 'Share link token' })
  @ApiResponse({
    status: 200,
    description: 'Password verified successfully',
    type: AccessShareLinkResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid password' })
  @ApiResponse({ status: 404, description: 'Share link not found or expired' })
  async verifyShareLinkPassword(
    @Param('token') token: string,
    @Body() verifyDto: VerifyShareLinkPasswordDto,
  ): Promise<AccessShareLinkResponseDto> {
    return this.sharingService.verifyShareLinkPassword(token, verifyDto);
  }

  // ==================== Canvas Permissions ====================

  @Get('canvas/:canvasId/permissions')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.VIEWER, 'canvasId')
  @ApiOperation({ summary: 'List canvas permissions' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({
    status: 200,
    description: 'List of canvas permissions',
    type: CanvasPermissionsListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Canvas not found' })
  async listPermissions(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser() user: User,
  ): Promise<CanvasPermissionsListResponseDto> {
    return this.sharingService.listPermissions(canvasId, user.id);
  }

  @Post('canvas/:canvasId/permissions')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.EDITOR, 'canvasId')
  @ApiOperation({ summary: 'Add permission to canvas' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({
    status: 201,
    description: 'Permission added successfully',
    type: CanvasPermissionResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Canvas or user/team not found' })
  async addPermission(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Body() addDto: AddCanvasPermissionDto,
    @CurrentUser() user: User,
  ): Promise<CanvasPermissionResponseDto> {
    return this.sharingService.addPermission(canvasId, addDto, user.id);
  }

  @Patch('canvas/:canvasId/permissions/:permissionId')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.OWNER, 'canvasId')
  @ApiOperation({ summary: 'Update canvas permission' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiParam({ name: 'permissionId', description: 'Permission ID' })
  @ApiResponse({
    status: 200,
    description: 'Permission updated successfully',
    type: CanvasPermissionResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Permission not found' })
  async updatePermission(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
    @Body() updateDto: UpdateCanvasPermissionDto,
    @CurrentUser() user: User,
  ): Promise<CanvasPermissionResponseDto> {
    return this.sharingService.updatePermission(canvasId, permissionId, updateDto, user.id);
  }

  @Delete('canvas/:canvasId/permissions/:permissionId')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(PermissionGuard)
  @RequireCanvasPermission(CanvasPermissionRole.OWNER, 'canvasId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove canvas permission' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiParam({ name: 'permissionId', description: 'Permission ID' })
  @ApiResponse({ status: 204, description: 'Permission removed successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Permission not found' })
  async removePermission(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.sharingService.removePermission(canvasId, permissionId, user.id);
  }
}
