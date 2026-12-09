import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Canvas } from '../../entities/canvas.entity';
import { ImportHistory } from '../../entities/import-history.entity';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';
import {
  IMPORT_CANVAS_REPOSITORY,
  IMPORT_HISTORY_REPOSITORY,
  TypeOrmImportCanvasRepository,
  TypeOrmImportHistoryRepository,
} from './repositories';

/**
 * Import Module
 *
 * This module handles all canvas import functionality including:
 * - JSON Canvas format import
 * - Excalidraw format conversion
 * - Draw.io format conversion
 * - File upload handling
 * - URL-based import
 * - Import history tracking
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via ImportController
 * - Business logic via ImportService
 * - Format conversion utilities
 * - Import validation
 *
 * Supported import formats:
 * - JSON Canvas 1.0 (Obsidian compatible)
 * - Excalidraw (.excalidraw)
 * - Draw.io / diagrams.net (.drawio, .xml)
 * - Generic JSON with nodes/edges
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Canvas, ImportHistory])],
  controllers: [ImportController],
  providers: [
    { provide: IMPORT_CANVAS_REPOSITORY, useClass: TypeOrmImportCanvasRepository },
    { provide: IMPORT_HISTORY_REPOSITORY, useClass: TypeOrmImportHistoryRepository },
    ImportService,
  ],
  exports: [ImportService],
})
export class ImportModule {}
