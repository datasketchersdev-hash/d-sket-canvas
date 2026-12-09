import { Module } from '@nestjs/common';
import { InfrastructureModule } from './common/infrastructure/infrastructure.module';
import { PlatformModule } from './common/platform/platform.module';

import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth';
import { CanvasModule } from './modules/canvas/canvas.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { AiModule } from './modules/ai/ai.module';
import { CreditModule } from './modules/credit/credit.module';
import { GatewayModule } from './gateways/gateway.module';

// New RBAC modules
import { PermissionModule } from './modules/permission';
import { TeamModule } from './modules/team';
import { SharingModule } from './modules/sharing';
import { InvitationModule } from './modules/invitation';

// Folder module (Sprint 8)
import { FolderModule } from './modules/folder';

// Export/Import/Template modules (Sprint 9)
import { StorageModule } from './common/storage';
import { ExportModule } from './modules/export';
import { ImportModule } from './modules/import';
import { TawkToModule } from './modules/tawk-to/tawk-to.module';
import { SupportModule } from './modules/support/support.module';
import { TemplateModule } from './modules/template';

// File module (Sprint 9 - Images & Files)
import { FileModule } from './modules/file';

// Comment & Notification modules (Sprint 10)
import { CommentModule } from './modules/comment';
import { NotificationModule } from './modules/notification';

// Subscription & Payment modules (Sprint 11)
import { SubscriptionModule } from './modules/subscription';
import { PaymentModule } from './modules/payment';

// OG Image module
import { OgImageModule } from './modules/og-image/og-image.module';

// Referral module (#136)
import { ReferralModule } from './modules/referral/referral.module';

// Meeting module (MVP Week 1)
import { MeetingModule } from './modules/meeting/meeting.module';
import { MeetingTemplateModule } from './modules/meeting/meeting-template.module';

// STT common module (P1-A)
import { STTModule } from './common/stt/stt.module';

// User module (Settings sync)
import { UserModule } from './modules/user/user.module';

// Analytics module (#139)

// Onboarding module (#109)
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { BetaModule } from './modules/beta/beta.module';


/**
 * Main Application Module
 *
 * This is the root module that configures:
 * - Global configuration from environment variables
 * - Winston logging with configurable levels
 * - TypeORM database connection
 * - JWT authentication (globally applied)
 * - Feature modules (Health, Auth, Canvas, Workspace, AI, Credit)
 * - RBAC modules (Permission, Team, Sharing, Invitation)
 * - Folder module (Sprint 8)
 * - Export/Import/Template modules (Sprint 9)
 */
@Module({
  imports: [
    InfrastructureModule,
    PlatformModule,

    // RBAC modules (Sprint 7) - Must be loaded before GatewayModule
    PermissionModule, // Global module - provides PermissionService and guards

    // Core feature modules
    HealthModule,
    AuthModule,
    CanvasModule,
    WorkspaceModule,
    CreditModule,
    AiModule,
    GatewayModule,
    TeamModule,
    SharingModule,
    InvitationModule,

    // Folder module (Sprint 8)
    FolderModule,

    // Export/Import/Template modules (Sprint 9)
    StorageModule, // Global module for file storage
    ExportModule,
    ImportModule,
    TawkToModule,
    SupportModule,
    TemplateModule,
    FileModule, // File upload and management

    // Comment & Notification modules (Sprint 10)
    CommentModule,
    NotificationModule,

    // Subscription & Payment modules (Sprint 11)
    SubscriptionModule,
    PaymentModule,

    // OG Image module
    OgImageModule,

    // Referral module (#136)
    ReferralModule,

    // STT common module (P1-A) — provides STTService globally
    STTModule,

    // Meeting module (MVP Week 1)
    MeetingModule,
    MeetingTemplateModule,

    // User module (Settings sync)
    UserModule,

    // Analytics module (#139)

    // Onboarding module (#109)
    OnboardingModule,
    BetaModule,
  ],
})
export class AppModule {}
