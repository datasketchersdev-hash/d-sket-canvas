import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanvasController } from './canvas.controller';
import { CanvasService } from './canvas.service';
import { HistoryController } from './history.controller';
import { HistoryService } from './history.service';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasHistory } from '../../entities/canvas-history.entity';
import { User } from '../../entities/user.entity';
import { CanvasOwnerGuard, CanvasAccessGuard } from './guards';
import { ProPlanGuard } from './guards/pro-plan.guard';
import { UndoStackService } from '../../services/undo-stack.service';
import { HtmlExportService } from './html-export.service';
import { CanvasHistoryScheduler } from './canvas-history.scheduler';
import { CanvasOperationHistoryListener } from './history.listener';
import { UndoStackScheduler } from './undo-stack.scheduler';
import { UndoStackEntry } from '../../entities/undo-stack-entry.entity';
import { SharingModule } from '../sharing/sharing.module';
import { TemplateModule } from '../template/template.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { Subscription } from '../../entities/subscription.entity';
import { TypeOrmBaseRepository } from '../../common/database';

// Repository abstraction (P0 Step 4)
import {
  TypeOrmCanvasRepository,
  CANVAS_REPOSITORY,
  TypeOrmCanvasHistoryRepository,
  CANVAS_HISTORY_REPOSITORY,
  CANVAS_USER_REPOSITORY,
} from './repositories';

/**
 * Canvas Module
 *
 * This module handles all canvas-related functionality including:
 * - Canvas CRUD operations
 * - Canvas element (nodes/edges) management
 * - JSON Canvas 1.0 format validation and export
 * - History management and version control
 * - Undo/Redo operations
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via CanvasController and HistoryController
 * - Business logic via CanvasService and HistoryService
 * - Permission guards for owner-only operations
 * - Undo/Redo stack management via UndoStackService
 *
 * Note: Real-time collaboration via WebSocket is handled by GatewayModule
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Canvas, CanvasHistory, User, Subscription, UndoStackEntry]),
    SharingModule,
    TemplateModule,
    SubscriptionModule,
  ],
  controllers: [CanvasController, HistoryController],
  providers: [
    CanvasService,
    HistoryService,
    CanvasOwnerGuard,
    CanvasAccessGuard,
    ProPlanGuard,
    UndoStackService,
    HtmlExportService,
    CanvasHistoryScheduler, // #1166 — nightly history cleanup cron
    CanvasOperationHistoryListener, // #1164 — WebSocket op → canvas_history sync
    UndoStackScheduler, // #1168 — nightly undo_stack_entries cleanup
    // Repository providers (P0 Step 4)
    TypeOrmCanvasRepository,
    { provide: CANVAS_REPOSITORY, useExisting: TypeOrmCanvasRepository },
    TypeOrmCanvasHistoryRepository,
    { provide: CANVAS_HISTORY_REPOSITORY, useExisting: TypeOrmCanvasHistoryRepository },
    {
      provide: CANVAS_USER_REPOSITORY,
      useFactory: (repo: Repository<User>) => new TypeOrmBaseRepository<User>(repo),
      inject: [getRepositoryToken(User)],
    },
  ],
  exports: [CanvasService, HistoryService, UndoStackService],
})
export class CanvasModule {}
