import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  ParseUUIDPipe,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { NotificationService } from './notification.service';
import {
  QueryNotificationsDto,
  MarkAsReadDto,
  NotificationResponseDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
} from './dto';

/**
 * NotificationController handles notification API endpoints
 */
@ApiTags('Notifications')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  /**
   * List notifications for current user
   */
  @Get()
  @ApiOperation({
    summary: 'List notifications',
    description: 'Get all notifications for the current user',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Notifications retrieved successfully',
    type: NotificationListResponseDto,
  })
  async listNotifications(
    @CurrentUser() user: User,
    @Query() query: QueryNotificationsDto,
  ): Promise<NotificationListResponseDto> {
    return this.notificationService.listNotifications(user.id, query);
  }

  /**
   * Get unread notification count
   */
  @Get('unread-count')
  @ApiOperation({
    summary: 'Get unread count',
    description: 'Get the number of unread notifications',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Unread count retrieved',
    type: UnreadCountResponseDto,
  })
  async getUnreadCount(@CurrentUser() user: User): Promise<UnreadCountResponseDto> {
    const count = await this.notificationService.getUnreadCount(user.id);
    return { count };
  }

  /**
   * Mark notifications as read
   */
  @Post('mark-read')
  @ApiOperation({
    summary: 'Mark as read',
    description: 'Mark specific notifications or all notifications as read',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Notifications marked as read',
    schema: {
      type: 'object',
      properties: {
        affected: { type: 'number' },
      },
    },
  })
  async markAsRead(
    @CurrentUser() user: User,
    @Body() dto: MarkAsReadDto,
  ): Promise<{ affected: number }> {
    const affected = await this.notificationService.markAsRead(user.id, dto.ids);
    return { affected };
  }

  /**
   * Mark a single notification as read
   */
  @Post(':id/read')
  @ApiOperation({
    summary: 'Mark one as read',
    description: 'Mark a specific notification as read',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Notification marked as read',
    type: NotificationResponseDto,
  })
  async markOneAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<NotificationResponseDto> {
    return this.notificationService.markOneAsRead(id, user.id);
  }
}
