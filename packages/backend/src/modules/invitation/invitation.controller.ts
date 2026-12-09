import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { InvitationService } from './invitation.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities';
import {
  CreateInvitationDto,
  InvitationResponseDto,
  InvitationListResponseDto,
  AcceptInvitationResponseDto,
} from './dto';

/**
 * Invitation Controller
 *
 * Handles invitation management for workspaces, teams, and canvases.
 */
@ApiTags('Invitations')
@ApiBearerAuth('JWT-auth')
@Controller('invitations')
export class InvitationController {
  constructor(private readonly invitationService: InvitationService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED) // #716: explicit 201 (default is 200 without this decorator)
  @ApiOperation({ summary: 'Create an invitation' })
  @ApiResponse({
    status: 201,
    description: 'Invitation created successfully',
    type: InvitationResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  @ApiResponse({ status: 409, description: 'Invitation already exists' })
  async createInvitation(
    @Body() createDto: CreateInvitationDto,
    @CurrentUser() user: User,
  ): Promise<InvitationResponseDto> {
    return this.invitationService.createInvitation(createDto, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Get pending invitations for current user' })
  @ApiResponse({
    status: 200,
    description: 'List of pending invitations',
    type: InvitationListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getPendingInvitations(@CurrentUser() user: User): Promise<InvitationListResponseDto> {
    return this.invitationService.getPendingInvitations(user.id);
  }

  @Post(':token/accept')
  @ApiOperation({ summary: 'Accept an invitation' })
  @ApiParam({ name: 'token', description: 'Invitation token' })
  @ApiResponse({
    status: 200,
    description: 'Invitation accepted successfully',
    type: AcceptInvitationResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired invitation' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  @ApiResponse({ status: 409, description: 'Already a member' })
  async acceptInvitation(
    @Param('token') token: string,
    @CurrentUser() user: User,
  ): Promise<AcceptInvitationResponseDto> {
    return this.invitationService.acceptInvitation(token, user.id);
  }

  @Post(':token/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Decline an invitation' })
  @ApiParam({ name: 'token', description: 'Invitation token' })
  @ApiResponse({ status: 204, description: 'Invitation declined successfully' })
  @ApiResponse({ status: 400, description: 'Invalid invitation' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Invitation not for this user' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  async declineInvitation(@Param('token') token: string, @CurrentUser() user: User): Promise<void> {
    await this.invitationService.declineInvitation(token, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel an invitation (inviter only)' })
  @ApiParam({ name: 'id', description: 'Invitation ID' })
  @ApiResponse({ status: 204, description: 'Invitation cancelled successfully' })
  @ApiResponse({ status: 400, description: 'Cannot cancel accepted invitation' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Only inviter can cancel' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  async cancelInvitation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.invitationService.cancelInvitation(id, user.id);
  }
}
