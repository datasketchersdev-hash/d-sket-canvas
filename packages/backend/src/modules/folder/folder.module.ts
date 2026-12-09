import { Module } from '@nestjs/common';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder, Canvas, Workspace } from '../../entities';
import { FolderController } from './folder.controller';
import { FolderItemController } from './folder-item.controller';
import { FolderTreeController } from './folder-tree.controller';
import { FolderOperationsController } from './folder-operations.controller';
import { FolderService } from './folder.service';
import { FolderOwnerGuard } from './guards/folder-owner.guard';

// Repository abstraction (P0 Step 4)
import {
  TypeOrmFolderRepository,
  FOLDER_REPOSITORY,
  TypeOrmFolderCanvasRepository,
  FOLDER_CANVAS_REPOSITORY,
} from './repositories';

/**
 * Folder Module
 *
 * This module handles all folder-related functionality including:
 * - Folder CRUD operations
 * - Tree operations (get tree, children, ancestors, descendants)
 * - Move and reorder operations
 * - Path management using materialized path pattern
 * - Search functionality
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via FolderController
 * - Business logic via FolderService
 * - Integration with workspace permission guards
 */
@Module({
  imports: [TypeOrmModule.forFeature([Folder, Canvas, Workspace])],
  controllers: [
    FolderController,
    FolderItemController,
    FolderTreeController,
    FolderOperationsController,
  ],
  providers: [
    FolderService,
    FolderOwnerGuard,
    // Repository providers (P0 Step 4)
    TypeOrmFolderRepository,
    { provide: FOLDER_REPOSITORY, useExisting: TypeOrmFolderRepository },
    {
      provide: FOLDER_CANVAS_REPOSITORY,
      useFactory: (repo: Repository<Canvas>) => new TypeOrmFolderCanvasRepository(repo),
      inject: [getRepositoryToken(Canvas)],
    },
  ],
  exports: [FolderService],
})
export class FolderModule {}
