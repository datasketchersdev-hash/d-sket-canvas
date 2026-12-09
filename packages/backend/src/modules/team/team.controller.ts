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
import { TeamService } from './team.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User, WorkspaceMemberRole, TeamMemberRole } from '../../entities';
import { RequireWorkspacePermission, RequireTeamPermission, PermissionGuard } from '../permission';
import {
  CreateTeamDto,
  UpdateTeamDto,
  AddTeamMemberDto,
  UpdateTeamMemberRoleDto,
  TeamDetailResponseDto,
  TeamListResponseDto,
  TeamMemberResponseDto,
  TeamMemberListResponseDto,
  PaginationQueryDto,
} from './dto';

/**
 * Team Controller
 *
 * Handles team-related HTTP endpoints within workspaces.
 */
@ApiTags('Teams')
@ApiBearerAuth('JWT-auth')
@Controller()
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  // ==================== Workspace-scoped endpoints ====================

  @Post('workspaces/:workspaceId/teams')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.ADMIN)
  @ApiOperation({ summary: 'Create a new team in workspace' })
  @ApiParam({ name: 'workspaceId', description: 'Workspace ID' })
  @ApiResponse({
    status: 201,
    description: 'Team created successfully',
    type: TeamDetailResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  @ApiResponse({ status: 409, description: 'Team name already exists' })
  async createTeam(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() createDto: CreateTeamDto,
    @CurrentUser() user: User,
  ): Promise<TeamDetailResponseDto> {
    return this.teamService.createTeam(workspaceId, createDto, user.id);
  }

  @Get('workspaces/:workspaceId/teams')
  @UseGuards(PermissionGuard)
  @RequireWorkspacePermission(WorkspaceMemberRole.GUEST)
  @ApiOperation({ summary: 'Get teams in workspace' })
  @ApiParam({ name: 'workspaceId', description: 'Workspace ID' })
  @ApiResponse({
    status: 200,
    description: 'List of teams',
    type: TeamListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  async getTeams(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: User,
  ): Promise<TeamListResponseDto> {
    return this.teamService.getTeams(workspaceId, user.id, query.page, query.limit);
  }

  // ==================== Team-scoped endpoints ====================

  @Get('teams/:id')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.MEMBER, 'id')
  @ApiOperation({ summary: 'Get team by ID' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiResponse({
    status: 200,
    description: 'Team details',
    type: TeamDetailResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async getTeam(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<TeamDetailResponseDto> {
    return this.teamService.getTeamById(id, user.id);
  }

  @Patch('teams/:id')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Update team' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiResponse({
    status: 200,
    description: 'Team updated successfully',
    type: TeamDetailResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async updateTeam(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateTeamDto,
    @CurrentUser() user: User,
  ): Promise<TeamDetailResponseDto> {
    return this.teamService.updateTeam(id, updateDto, user.id);
  }

  @Delete('teams/:id')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.ADMIN, 'id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete team' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiResponse({ status: 204, description: 'Team deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async deleteTeam(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.teamService.deleteTeam(id, user.id);
  }

  // ==================== Team Members ====================

  @Get('teams/:id/members')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.MEMBER, 'id')
  @ApiOperation({ summary: 'Get team members' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of team members',
    type: TeamMemberListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async getMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: User,
  ): Promise<TeamMemberListResponseDto> {
    return this.teamService.getMembers(id, user.id, query.page, query.limit);
  }

  @Post('teams/:id/members')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Add member to team' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiResponse({
    status: 201,
    description: 'Member added successfully',
    type: TeamMemberResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team or user not found' })
  @ApiResponse({ status: 409, description: 'User is already a member' })
  async addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() addMemberDto: AddTeamMemberDto,
    @CurrentUser() user: User,
  ): Promise<TeamMemberResponseDto> {
    return this.teamService.addMember(id, addMemberDto, user.id);
  }

  @Patch('teams/:id/members/:userId')
  @UseGuards(PermissionGuard)
  @RequireTeamPermission(TeamMemberRole.ADMIN, 'id')
  @ApiOperation({ summary: 'Update team member role' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiParam({ name: 'userId', description: 'User ID of the member' })
  @ApiResponse({
    status: 200,
    description: 'Member role updated successfully',
    type: TeamMemberResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team or member not found' })
  async updateMemberRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() updateDto: UpdateTeamMemberRoleDto,
    @CurrentUser() user: User,
  ): Promise<TeamMemberResponseDto> {
    return this.teamService.updateMemberRole(id, userId, updateDto, user.id);
  }

  @Delete('teams/:id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove member from team' })
  @ApiParam({ name: 'id', description: 'Team ID' })
  @ApiParam({ name: 'userId', description: 'User ID of the member' })
  @ApiResponse({ status: 204, description: 'Member removed successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Team or member not found' })
  async removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.teamService.removeMember(id, userId, user.id);
  }
}
