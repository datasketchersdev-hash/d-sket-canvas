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
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceService } from './workspace.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User, WorkspaceMemberRole } from '../../entities';
import { RequireWorkspacePermission, PermissionGuard } from '../permission';
import {
  CreateWorkspaceDto,
  UpdateWorkspaceDto,
  AddWorkspaceMemberDto,
  UpdateWorkspaceMemberRoleDto,
  WorkspaceQueryDto,
  WorkspaceDetailResponseDto,
  WorkspaceListResponseDto,
  WorkspaceMemberResponseDto,
} from './dto';

/**
 * Workspace Controller
 *
 * Handles all workspace-related HTTP endpoints.
 */
// #715: Explicit class-level guard
@ApiTags('Workspaces')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('workspaces')
export class WorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new workspace' })
  @ApiResponse({
    status: 201,
    description: 'Workspace created successfully',
    type: WorkspaceDetailResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 409, description: 'Workspace slug already exists' })
  async createWorkspace(
    @Body() createDto: CreateWorkspaceDto,
    @CurrentUser() user: User,
  ): Promise<WorkspaceDetailResponseDto> {
    return this.workspaceService.createWorkspace(createDto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Get all workspaces for current user' })
  @ApiResponse({
    status: 200,
    description: 'List of workspaces',
    type: WorkspaceListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getWorkspaces(
    @Query() query: WorkspaceQueryDto,
    @CurrentUser() user: User,
  ): Promise<WorkspaceListResponseDto> {
    return this.workspaceService.getWorkspaces(user.id, query);
  }

  @Get('default')
  @ApiOperation({ summary: 'Get or create default workspace for current user' })
  @ApiResponse({
    status: 200,
    description: 'Default workspace',
    type: WorkspaceDetailResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getDefaultWorkspace(@CurrentUser() user: User): Promise<WorkspaceDetailResponseDto> {
    return this.workspaceService.getOrCreateDefaultWorkspace(user.id);
  }

  @Get(':id')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST, 'id')
  @ApiOperation({ summary: 'Get workspace by ID' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({
    status: 200,
    description: 'Workspace details',
    type: WorkspaceDetailResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  async getWorkspace(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<WorkspaceDetailResponseDto> {
    return this.workspaceService.getWorkspaceById(id, user.id);
  }

  @Patch(':id')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Update workspace' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({
    status: 200,
    description: 'Workspace updated successfully',
    type: WorkspaceDetailResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  @ApiResponse({ status: 409, description: 'Workspace slug already exists' })
  async updateWorkspace(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateWorkspaceDto,
    @CurrentUser() user: User,
  ): Promise<WorkspaceDetailResponseDto> {
    return this.workspaceService.updateWorkspace(id, updateDto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete workspace (owner only)' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({ status: 204, description: 'Workspace deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - only owner can delete' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  async deleteWorkspace(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.workspaceService.deleteWorkspace(id, user.id);
  }

  // ==================== Member Management ====================

  @Get(':id/members')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST, 'id')
  @ApiOperation({ summary: 'Get workspace members' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({
    status: 200,
    description: 'List of workspace members',
    type: [WorkspaceMemberResponseDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  async getMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<WorkspaceMemberResponseDto[]> {
    return this.workspaceService.getMembers(id, user.id);
  }

  @Post(':id/members')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Add member to workspace' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({
    status: 201,
    description: 'Member added successfully',
    type: WorkspaceMemberResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace or user not found' })
  @ApiResponse({ status: 409, description: 'User is already a member' })
  async addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() addMemberDto: AddWorkspaceMemberDto,
    @CurrentUser() user: User,
  ): Promise<WorkspaceMemberResponseDto> {
    return this.workspaceService.addMember(id, addMemberDto, user.id);
  }

  @Patch(':id/members/:userId')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Update member role' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiParam({ name: 'userId', description: 'User ID of the member' })
  @ApiResponse({
    status: 200,
    description: 'Member role updated successfully',
    type: WorkspaceMemberResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace or member not found' })
  async updateMemberRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() updateDto: UpdateWorkspaceMemberRoleDto,
    @CurrentUser() user: User,
  ): Promise<WorkspaceMemberResponseDto> {
    return this.workspaceService.updateMemberRole(id, userId, updateDto, user.id);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.MEMBER, 'id')
  @ApiOperation({ summary: 'Remove member from workspace' })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiParam({ name: 'userId', description: 'User ID of the member' })
  @ApiResponse({ status: 204, description: 'Member removed successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace or member not found' })
  async removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.workspaceService.removeMember(id, userId, user.id);
  }
}
