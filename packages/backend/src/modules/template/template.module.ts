import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasTemplate } from '../../entities/canvas-template.entity';
import { User } from '../../entities/user.entity';
import { Subscription } from '../../entities/subscription.entity';
import { TemplateController } from './template.controller';
import { TemplateService } from './template.service';
import {
  TEMPLATE_CANVAS_TEMPLATE_REPOSITORY,
  TEMPLATE_CANVAS_REPOSITORY,
  TEMPLATE_USER_REPOSITORY,
  TEMPLATE_SUBSCRIPTION_REPOSITORY,
  TypeOrmTemplateCanvasTemplateRepository,
  TypeOrmTemplateCanvasRepository,
  TypeOrmTemplateUserRepository,
  TypeOrmTemplateSubscriptionRepository,
} from './repositories';

/**
 * Template Module
 *
 * This module handles all canvas template functionality including:
 * - Creating templates from canvases
 * - Listing and searching templates
 * - Applying templates to canvases
 * - Template management (CRUD)
 * - Category management
 *
 * @remarks
 * The module provides:
 * - RESTful API endpoints via TemplateController
 * - Business logic via TemplateService
 * - Support for public and workspace-scoped templates
 *
 * Template features:
 * - Category-based organization
 * - Tag-based filtering
 * - Usage tracking
 * - Official/curated templates support
 * - Soft delete for recovery
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([CanvasTemplate, Canvas, User, Subscription])],
  controllers: [TemplateController],
  providers: [
    TemplateService,
    { provide: TEMPLATE_CANVAS_TEMPLATE_REPOSITORY, useClass: TypeOrmTemplateCanvasTemplateRepository },
    { provide: TEMPLATE_CANVAS_REPOSITORY, useClass: TypeOrmTemplateCanvasRepository },
    { provide: TEMPLATE_USER_REPOSITORY, useClass: TypeOrmTemplateUserRepository },
    { provide: TEMPLATE_SUBSCRIPTION_REPOSITORY, useClass: TypeOrmTemplateSubscriptionRepository },
  ],
  exports: [TemplateService],
})
export class TemplateModule {}
