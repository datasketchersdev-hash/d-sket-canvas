/**
 * MeetingTemplateController (#105)
 *
 * REST endpoints for meeting template CRUD + carryover.
 */

import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MeetingTemplateService, UpdateMeetingTemplatePayload } from './meeting-template.service';
import { CreateMeetingTemplateDto } from './dto/meeting-template.dto';

// #715: Explicit class-level guard for defense-in-depth (global APP_GUARD is not guaranteed
// to cover routes added after module initialization or in edge-case middleware configurations)
@ApiTags('Meeting Templates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('meeting/templates')
export class MeetingTemplateController {
  constructor(private readonly service: MeetingTemplateService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a meeting template' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateMeetingTemplateDto,
  ): Promise<unknown> {
    return this.service.create(userId, dto);
  }

  @Get('canvas/:canvasId')
  @ApiOperation({ summary: 'List meeting templates for a canvas' })
  async list(@Param('canvasId', ParseUUIDPipe) canvasId: string): Promise<unknown> {
    return this.service.getByCanvas(canvasId);
  }

  @Get(':id/start')
  @ApiOperation({ summary: 'Build starting state from template (with carryover)' })
  async startingState(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<unknown> {
    return this.service.buildStartingState(id, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a meeting template' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMeetingTemplatePayload,
  ): Promise<unknown> {
    return this.service.update(id, userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a meeting template' })
  async remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.delete(id, userId);
  }

  @Post(':id/link/:sessionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Link session to template for next carryover' })
  async link(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<{ success: boolean }> {
    await this.service.linkSession(id, sessionId);
    return { success: true };
  }
}
