import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../entities/user.entity';
import { Canvas } from '../../entities/canvas.entity';
import { CanvasTemplate } from '../../entities/canvas-template.entity';
import { WorkspaceModule } from '../workspace/workspace.module';
import { OnboardingService } from './onboarding.service';
import { OnboardingController } from './onboarding.controller';
import {
  ONBOARDING_USER_REPOSITORY,
  ONBOARDING_CANVAS_REPOSITORY,
  ONBOARDING_CANVAS_TEMPLATE_REPOSITORY,
  TypeOrmOnboardingUserRepository,
  TypeOrmOnboardingCanvasRepository,
  TypeOrmOnboardingCanvasTemplateRepository,
} from './repositories';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Canvas, CanvasTemplate]),
    WorkspaceModule, // provides WorkspaceService (getOrCreateDefaultWorkspace)
  ],
  controllers: [OnboardingController],
  providers: [
    OnboardingService,
    { provide: ONBOARDING_USER_REPOSITORY, useClass: TypeOrmOnboardingUserRepository },
    { provide: ONBOARDING_CANVAS_REPOSITORY, useClass: TypeOrmOnboardingCanvasRepository },
    { provide: ONBOARDING_CANVAS_TEMPLATE_REPOSITORY, useClass: TypeOrmOnboardingCanvasTemplateRepository },
  ],
  exports: [OnboardingService],
})
export class OnboardingModule {}
