import {
  Controller,
  Post,
  Get,
  Put,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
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
import { ExportService } from './export.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ExportFormat } from '../../entities/export-settings.entity';
import {
  ExportOptionsDto,
  ExportResultDto,
  ExportPreviewDto,
  SaveExportSettingsDto,
  ExportSettingsResponseDto,
  AllExportSettingsResponseDto,
} from './dto';

/**
 * Export Controller
 *
 * Handles canvas export operations and export settings management.
 * All routes require JWT authentication.
 */
@ApiTags('Export')
@ApiBearerAuth('JWT-auth')
@Controller('canvas')
@ApiExtraModels(ExportOptionsDto, ExportResultDto, ExportPreviewDto, SaveExportSettingsDto)
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  /**
   * Export canvas to specified format
   */
  @Post(':id/export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Export canvas',
    description:
      'Exports the canvas in the specified format (JSON, PNG, SVG, or PDF). Returns a download URL that expires after 1 hour.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: ExportOptionsDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Export successful, returns download URL',
    type: ExportResultDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid export options',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  async exportCanvas(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() exportOptions: ExportOptionsDto,
  ): Promise<ExportResultDto> {
    switch (exportOptions.format) {
      case ExportFormat.JSON:
        return this.exportService.exportToJSON(id, userId, exportOptions.jsonOptions);
      case ExportFormat.PNG:
        return this.exportService.exportToPNG(id, userId, exportOptions.pngOptions);
      case ExportFormat.SVG:
        return this.exportService.exportToSVG(id, userId, exportOptions.svgOptions);
      case ExportFormat.PDF:
        return this.exportService.exportToPDF(id, userId, exportOptions.pdfOptions);
      default:
        return this.exportService.exportToJSON(id, userId);
    }
  }

  /**
   * Get export settings for a canvas
   */
  @Get(':id/export/settings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get export settings',
    description: "Gets the user's saved export settings for a canvas, organized by format.",
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Export settings retrieved',
    type: AllExportSettingsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  async getExportSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<AllExportSettingsResponseDto> {
    return this.exportService.getExportSettings(id, userId);
  }

  /**
   * Save export settings for a canvas
   */
  @Put(':id/export/settings')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Save export settings',
    description:
      'Saves export settings for a specific format. Can be marked as default for future exports.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiBody({ type: SaveExportSettingsDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Export settings saved',
    type: ExportSettingsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid settings data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  async saveExportSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() settingsDto: SaveExportSettingsDto,
  ): Promise<ExportSettingsResponseDto> {
    return this.exportService.saveExportSettings(id, userId, settingsDto);
  }

  /**
   * Get export preview (thumbnail)
   */
  @Get(':id/export/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get export preview',
    description: 'Generates a thumbnail preview of the canvas for export visualization.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Preview generated',
    type: ExportPreviewDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  async getExportPreview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<ExportPreviewDto> {
    return this.exportService.getExportPreview(id, userId);
  }
}
