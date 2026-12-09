import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiExtraModels,
} from '@nestjs/swagger';
import { TemplateService } from './template.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateTemplateDto,
  UpdateTemplateDto,
  TemplateQueryDto,
  TemplateResponseDto,
  TemplateListDto,
  UseTemplateResultDto,
  TemplateCategoriesResponseDto,
} from './dto';

/**
 * Template Controller
 *
 * Handles template operations including creating, listing, and using templates.
 * All routes require JWT authentication.
 */
@ApiTags('Templates')
@ApiBearerAuth('JWT-auth')
@Controller('templates')
@ApiExtraModels(CreateTemplateDto, UpdateTemplateDto, TemplateQueryDto, TemplateResponseDto)
export class TemplateController {
  constructor(private readonly templateService: TemplateService) {}

  /**
   * Create a new template from a canvas
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create template',
    description:
      'Creates a new template from an existing canvas. Only the canvas owner can create a template from it.',
  })
  @ApiBody({ type: CreateTemplateDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Template created successfully',
    type: TemplateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - no permission to create template from this canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Source canvas not found',
  })
  async createTemplate(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateTemplateDto,
  ): Promise<TemplateResponseDto> {
    return this.templateService.createTemplate(userId, dto);
  }

  /**
   * Get list of templates
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List templates',
    description:
      'Returns a paginated list of templates. Supports filtering by category, search, tags, and more.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template list',
    type: TemplateListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getTemplates(
    @CurrentUser('id') userId: string,
    @Query() query: TemplateQueryDto,
  ): Promise<TemplateListDto> {
    return this.templateService.getTemplates(query, userId);
  }

  /**
   * Get available template categories
   */
  @Get('categories')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  @ApiOperation({
    summary: 'Get template categories',
    description: 'Returns a list of available template categories with their template counts.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Categories list',
    type: TemplateCategoriesResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getCategories(@CurrentUser('id') userId: string): Promise<TemplateCategoriesResponseDto> {
    return this.templateService.getCategories(userId);
  }

  /**
   * Get a single template by ID
   */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get template',
    description: 'Returns details of a single template. User must have access to the template.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Template UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template details',
    type: TemplateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found or no access',
  })
  async getTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<TemplateResponseDto> {
    return this.templateService.getTemplate(id, userId);
  }

  /**
   * Update a template
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update template',
    description: 'Updates a template. Only the template creator can update it.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Template UUID',
  })
  @ApiBody({ type: UpdateTemplateDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template updated successfully',
    type: TemplateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - not the template creator',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  async updateTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateTemplateDto,
  ): Promise<TemplateResponseDto> {
    return this.templateService.updateTemplate(id, userId, dto);
  }

  /**
   * Use a template (apply to canvas)
   */
  @Post(':id/use')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Use template',
    description:
      'Applies a template to an existing canvas, replacing its content with the template data.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Template UUID',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['canvasId'],
      properties: {
        canvasId: {
          type: 'string',
          format: 'uuid',
          description: 'Target canvas UUID',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Template applied successfully',
    type: UseTemplateResultDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - no permission to modify target canvas',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template or canvas not found',
  })
  async useTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body('canvasId', ParseUUIDPipe) canvasId: string,
  ): Promise<UseTemplateResultDto> {
    return this.templateService.useTemplate(id, canvasId, userId);
  }

  /**
   * Delete a template (soft delete)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete template',
    description: 'Soft deletes a template. Only the template creator can delete it.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Template UUID',
  })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Template deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - not the template creator',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Template not found',
  })
  async deleteTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<void> {
    await this.templateService.deleteTemplate(id, userId);
  }
}
