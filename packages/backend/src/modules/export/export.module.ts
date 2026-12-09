import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Canvas } from '../../entities/canvas.entity';
import { ExportSettings } from '../../entities/export-settings.entity';
import { ExportController } from './export.controller';
import { ExportService } from './export.service';
import { SubscriptionModule } from '../subscription';
import {
  EXPORT_CANVAS_REPOSITORY,
  EXPORT_SETTINGS_REPOSITORY,
  TypeOrmExportCanvasRepository,
  TypeOrmExportSettingsRepository,
} from './repositories';

/**
 * Export Module
 *
 * This module handles all canvas export functionality including:
 * - JSON Canvas format export
 * - PNG image export
 * - SVG export
 * - PDF document export
 * - Export settings management
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via ExportController
 * - Business logic via ExportService
 * - Integration with StorageModule for file storage
 *
 * Supported export formats:
 * - JSON: JSON Canvas 1.0 format (Obsidian compatible)
 * - PNG: Raster image with configurable dimensions and quality
 * - SVG: Vector graphics with optional styles and fonts
 * - PDF: Document with page size, orientation, and metadata options
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Canvas, ExportSettings]),
    SubscriptionModule, // for PlanLimitService (watermark plan check)
  ],
  controllers: [ExportController],
  providers: [
    { provide: EXPORT_CANVAS_REPOSITORY, useClass: TypeOrmExportCanvasRepository },
    { provide: EXPORT_SETTINGS_REPOSITORY, useClass: TypeOrmExportSettingsRepository },
    ExportService,
  ],
  exports: [ExportService],
})
export class ExportModule {}
