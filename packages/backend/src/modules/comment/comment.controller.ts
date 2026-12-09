import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ParseUUIDPipe,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { CommentService } from './comment.service';
import {
  CreateCommentDto,
  UpdateCommentDto,
  ResolveCommentDto,
  AddReactionDto,
  QueryCommentsDto,
  CommentResponseDto,
  CommentListResponseDto,
  CommentThreadResponseDto,
  UnresolvedCountResponseDto,
  ToggleReactionResponseDto,
} from './dto';

/**
 * CommentController handles comment API endpoints
 */
@ApiTags('Comments')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('comments')
export class CommentController {
  constructor(private readonly commentService: CommentService) {}

  /**
   * Create a new comment
   */
  @Post()
  @ApiOperation({
    summary: 'Create comment',
    description: 'Create a new comment on a canvas, node, or edge',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Comment created successfully',
    type: CommentResponseDto,
  })
  async createComment(
    @CurrentUser() user: User,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentResponseDto> {
    return this.commentService.createComment(user.id, dto);
  }

  /**
   * List comments for a canvas
   */
  @Get('canvas/:canvasId')
  @ApiOperation({
    summary: 'List canvas comments',
    description: 'Get all comments for a canvas with pagination',
  })
  @ApiParam({ name: 'canvasId', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comments retrieved successfully',
    type: CommentListResponseDto,
  })
  async listComments(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser() user: User,
    @Query() query: QueryCommentsDto,
  ): Promise<CommentListResponseDto> {
    return this.commentService.listComments(canvasId, user.id, query);
  }

  /**
   * Get comments for a specific node
   */
  @Get('canvas/:canvasId/node/:nodeId')
  @ApiOperation({
    summary: 'Get node comments',
    description: 'Get all comments for a specific node',
  })
  @ApiParam({ name: 'canvasId', type: String, format: 'uuid' })
  @ApiParam({ name: 'nodeId', type: String })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comments retrieved successfully',
    type: [CommentResponseDto],
  })
  async getNodeComments(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @Param('nodeId') nodeId: string,
    @CurrentUser() user: User,
  ): Promise<CommentResponseDto[]> {
    return this.commentService.getCommentsByNode(canvasId, nodeId, user.id);
  }

  /**
   * Get unresolved comment count for a canvas
   */
  @Get('canvas/:canvasId/unresolved-count')
  @ApiOperation({
    summary: 'Get unresolved count',
    description: 'Get the count of unresolved comments for a canvas',
  })
  @ApiParam({ name: 'canvasId', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Unresolved count retrieved successfully',
    type: UnresolvedCountResponseDto,
  })
  async getUnresolvedCount(
    @Param('canvasId', ParseUUIDPipe) canvasId: string,
    @CurrentUser() user: User,
  ): Promise<UnresolvedCountResponseDto> {
    return this.commentService.getUnresolvedCount(canvasId, user.id);
  }

  /**
   * Get a single comment
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Get comment',
    description: 'Get a single comment by ID',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comment retrieved successfully',
    type: CommentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Comment not found',
  })
  async getComment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<CommentResponseDto> {
    return this.commentService.getComment(id, user.id);
  }

  /**
   * Get comment thread (comment with replies)
   */
  @Get(':id/thread')
  @ApiOperation({
    summary: 'Get comment thread',
    description: 'Get a comment with its replies',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({ name: 'replyPage', required: false, type: Number })
  @ApiQuery({ name: 'replyLimit', required: false, type: Number })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comment thread retrieved successfully',
    type: CommentThreadResponseDto,
  })
  async getCommentThread(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Query('replyPage', new DefaultValuePipe(undefined), new ParseIntPipe({ optional: true }))
    replyPage?: number,
    @Query('replyLimit', new DefaultValuePipe(undefined), new ParseIntPipe({ optional: true }))
    replyLimit?: number,
  ): Promise<CommentThreadResponseDto> {
    return this.commentService.getCommentThread(id, user.id, {
      ...(replyPage === undefined ? {} : { replyPage }),
      ...(replyLimit === undefined ? {} : { replyLimit }),
    });
  }

  /**
   * Update a comment
   */
  @Put(':id')
  @ApiOperation({
    summary: 'Update comment',
    description: 'Update a comment (author only)',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comment updated successfully',
    type: CommentResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Not authorized to edit this comment',
  })
  async updateComment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    return this.commentService.updateComment(id, user.id, dto);
  }

  /**
   * Delete a comment
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete comment',
    description: 'Delete a comment (author only)',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Comment deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Not authorized to delete this comment',
  })
  async deleteComment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.commentService.deleteComment(id, user.id);
  }

  /**
   * Resolve or unresolve a comment
   */
  @Post(':id/resolve')
  @ApiOperation({
    summary: 'Resolve comment',
    description: 'Mark a comment as resolved or unresolve it',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comment resolved/unresolved successfully',
    type: CommentResponseDto,
  })
  async resolveComment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: ResolveCommentDto,
  ): Promise<CommentResponseDto> {
    return this.commentService.resolveComment(id, user.id, dto.resolved ?? true);
  }

  /**
   * Add or toggle a reaction
   */
  @Post(':id/reactions')
  @ApiOperation({
    summary: 'Add reaction',
    description: 'Add an emoji reaction to a comment (toggles if already exists)',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reaction added/removed successfully',
    type: CommentResponseDto,
  })
  async addReaction(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: AddReactionDto,
  ): Promise<CommentResponseDto> {
    return this.commentService.addReaction(id, user.id, dto.emoji);
  }

  /**
   * Toggle a reaction (explicit add/remove with response)
   */
  @Post(':id/reactions/toggle')
  @ApiOperation({
    summary: 'Toggle reaction',
    description: 'Toggle an emoji reaction on a comment',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reaction toggled successfully',
    type: ToggleReactionResponseDto,
  })
  async toggleReaction(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Body() dto: AddReactionDto,
  ): Promise<ToggleReactionResponseDto> {
    return this.commentService.toggleReaction(id, user.id, dto.emoji);
  }

  /**
   * Remove a reaction
   */
  @Delete(':id/reactions/:emoji')
  @ApiOperation({
    summary: 'Remove reaction',
    description: 'Remove an emoji reaction from a comment',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiParam({ name: 'emoji', type: String })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reaction removed successfully',
    type: CommentResponseDto,
  })
  async removeReaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('emoji') emoji: string,
    @CurrentUser() user: User,
  ): Promise<CommentResponseDto> {
    let decodedEmoji: string;
    try {
      decodedEmoji = decodeURIComponent(emoji);
    } catch {
      throw new BadRequestException('Invalid emoji encoding');
    }
    return this.commentService.removeReaction(id, user.id, decodedEmoji);
  }
}
