/**
 * D-Sket Canvas - Entity Exports
 *
 * This file exports all TypeORM entities used in the application.
 * Import entities from this index for consistent module resolution.
 */

// User entity with OAuth support
import { User, AuthProvider, SpeechLanguage } from './user.entity';

// Canvas entity with JSON Canvas 1.0 compatibility
import {
  Canvas,
  CanvasStatus,
  type CanvasNode,
  type CanvasEdge,
  type CanvasViewport,
  type CanvasSettings,
} from './canvas.entity';

// Canvas history entity for version tracking
import {
  CanvasHistory,
  CanvasChangeType,
  type CanvasSnapshot,
  type ChangeMetadata,
} from './canvas-history.entity';

// Real-time synchronization entities
import {
  CanvasOperation,
  OperationType,
  OperationStatus,
  type OperationData,
  type InverseOperationData,
} from './canvas-operation.entity';

import {
  CanvasSession,
  type CursorPosition,
  type Viewport,
  type RedisSessionSchema,
} from './canvas-session.entity';

import {
  OperationConflict,
  ConflictType,
  ResolutionStrategy,
  type ResolutionData,
} from './operation-conflict.entity';

// Undo/Redo optimization entities
import { OperationSnapshot, type CanvasSnapshotData } from './operation-snapshot.entity';

import { UndoStack, StackType } from './undo-stack.entity';
import { UndoStackEntry } from './undo-stack-entry.entity';

// Workspace entity for organizational hierarchy
import { Workspace, type WorkspaceSettings } from './workspace.entity';

// Folder entity with Materialized Path pattern
import { Folder } from './folder.entity';

// Team and membership entities
import { BaseMember } from './base-member.entity';
import { Team } from './team.entity';
import { TeamMember, TeamMemberRole } from './team-member.entity';
import { WorkspaceMember, WorkspaceMemberRole } from './workspace-member.entity';

// Permission and sharing entities
import { CanvasPermission, CanvasPermissionRole } from './canvas-permission.entity';
import { Invitation, type InvitationRole } from './invitation.entity';
import { ShareLink, ShareLinkRole } from './share-link.entity';

// Referral system
import { Referral } from './referral.entity';

// Authentication entities
import { Session } from './session.entity';
import { RefreshToken } from './refresh-token.entity';

// Credit system entities
import { Credit } from './credit.entity';
import { CreditTransaction, CreditTransactionType } from './credit-transaction.entity';

// AI generation entities
import {
  AIPrompt,
  GenerationStatus,
  DiagramType,
  type GenerationOptions,
  type GenerationResult,
} from './ai-prompt.entity';

import { AIProvider, type ProviderConfig, type ProviderRateLimit } from './ai-provider.entity';

// Export/Import entities
import {
  ExportSettings,
  ExportFormat,
  type PngExportSettings,
  type PdfExportSettings,
  type SvgExportSettings,
  type JsonExportSettings,
  type ExportSettingsData,
} from './export-settings.entity';

import { CanvasTemplate, type TemplateCanvasData } from './canvas-template.entity';

import {
  ImportHistory,
  ImportSourceType,
  ImportSourceFormat,
  ImportStatus,
} from './import-history.entity';

// File storage entities
import { File, FileType, FileStatus, type FileMetadata } from './file.entity';

import {
  Thumbnail,
  ThumbnailSize,
  ThumbnailFormat,
  THUMBNAIL_DIMENSIONS,
} from './thumbnail.entity';

// Comment and notification entities
import { Comment, CommentStatus, CommentTargetType } from './comment.entity';

import { Reaction, ReactionEmoji } from './reaction.entity';

import { Mention } from './mention.entity';

import {
  Notification,
  NotificationType,
  NotificationPriority,
  type NotificationData,
} from './notification.entity';

// BYOK — User-owned AI API keys (AI-BYOK-001)
import { UserAiKey, type AiProvider } from './user-ai-key.entity';

// Subscription and payment entities (Sprint 11)
import {
  SubscriptionPlan,
  PlanType,
  BillingInterval,
  type PlanFeatures,
  DEFAULT_PLANS,
} from './subscription-plan.entity';

// Meeting entities (MVP Week 1)
import { MeetingSession, MeetingStatus, type MeetingOptions } from './meeting-session.entity';

import { MeetingTranscript } from './meeting-transcript.entity';
import { MeetingAudioJob } from './meeting-audio-job.entity';
import { MeetingTemplate } from './meeting-template.entity';
import { MeetingStructuringEvent } from './meeting-structuring-event.entity';
import { RegressionCorpus } from './regression-corpus.entity';

import {
  Subscription,
  SubscriptionStatus,
  CancellationReason,
  type SubscriptionMetadata,
} from './subscription.entity';

import {
  Payment,
  PaymentStatus,
  PaymentType,
  PaymentMethod,
  type PaymentMetadata,
} from './payment.entity';

import { PaymentHistoryArchive } from './payment-history-archive.entity';

// Re-export all
export {
  User,
  AuthProvider,
  SpeechLanguage,
  Canvas,
  CanvasStatus,
  type CanvasNode,
  type CanvasEdge,
  type CanvasViewport,
  type CanvasSettings,
  CanvasHistory,
  CanvasChangeType,
  type CanvasSnapshot,
  type ChangeMetadata,
  CanvasOperation,
  OperationType,
  OperationStatus,
  type OperationData,
  type InverseOperationData,
  CanvasSession,
  type CursorPosition,
  type Viewport,
  type RedisSessionSchema,
  OperationConflict,
  ConflictType,
  ResolutionStrategy,
  type ResolutionData,
  OperationSnapshot,
  type CanvasSnapshotData,
  UndoStack,
  StackType,
  UndoStackEntry,
  Workspace,
  type WorkspaceSettings,
  Folder,
  BaseMember,
  Team,
  TeamMember,
  TeamMemberRole,
  WorkspaceMember,
  WorkspaceMemberRole,
  CanvasPermission,
  CanvasPermissionRole,
  Invitation,
  type InvitationRole,
  ShareLink,
  ShareLinkRole,
  Referral,
  Session,
  RefreshToken,
  Credit,
  CreditTransaction,
  CreditTransactionType,
  AIPrompt,
  GenerationStatus,
  DiagramType,
  type GenerationOptions,
  type GenerationResult,
  AIProvider,
  type ProviderConfig,
  type ProviderRateLimit,
  ExportSettings,
  ExportFormat,
  type PngExportSettings,
  type PdfExportSettings,
  type SvgExportSettings,
  type JsonExportSettings,
  type ExportSettingsData,
  CanvasTemplate,
  type TemplateCanvasData,
  ImportHistory,
  ImportSourceType,
  ImportSourceFormat,
  ImportStatus,
  File,
  FileType,
  FileStatus,
  type FileMetadata,
  Thumbnail,
  ThumbnailSize,
  ThumbnailFormat,
  THUMBNAIL_DIMENSIONS,
  Comment,
  CommentStatus,
  CommentTargetType,
  Reaction,
  ReactionEmoji,
  Mention,
  Notification,
  NotificationType,
  NotificationPriority,
  type NotificationData,
  UserAiKey,
  type AiProvider,
  SubscriptionPlan,
  PlanType,
  BillingInterval,
  type PlanFeatures,
  DEFAULT_PLANS,
  MeetingSession,
  MeetingStatus,
  type MeetingOptions,
  MeetingTranscript,
  MeetingAudioJob,
  MeetingTemplate,
  MeetingStructuringEvent,
  RegressionCorpus,
  Subscription,
  SubscriptionStatus,
  CancellationReason,
  type SubscriptionMetadata,
  Payment,
  PaymentStatus,
  PaymentType,
  PaymentMethod,
  type PaymentMetadata,
  PaymentHistoryArchive,
};

/**
 * Array of all entities for TypeORM configuration
 * Use this when configuring TypeORM DataSource
 *
 * @example
 * ```typescript
 * import { entities } from './entities';
 *
 * const dataSource = new DataSource({
 *   // ... other options
 *   entities,
 * });
 * ```
 */
export const entities = [
  // User
  User,
  // Canvas & history
  Canvas,
  CanvasHistory,
  // Real-time synchronization
  CanvasOperation,
  CanvasSession,
  OperationConflict,
  // Undo/Redo optimization
  OperationSnapshot,
  UndoStack,
  UndoStackEntry,
  // Workspace & folder
  Workspace,
  Folder,
  // Team and membership
  Team,
  TeamMember,
  WorkspaceMember,
  // Permission and sharing
  CanvasPermission,
  Invitation,
  ShareLink,
  // Referral system
  Referral,
  // Authentication
  Session,
  RefreshToken,
  // Credit system
  Credit,
  CreditTransaction,
  // AI generation
  AIPrompt,
  AIProvider,
  // Export/Import
  ExportSettings,
  CanvasTemplate,
  ImportHistory,
  // File storage
  File,
  Thumbnail,
  // Comments and notifications
  Comment,
  Reaction,
  Mention,
  Notification,
  // BYOK — User-owned AI API keys (AI-BYOK-001)
  UserAiKey,
  // Subscription and payment
  SubscriptionPlan,
  Subscription,
  Payment,
  PaymentHistoryArchive,
  // Meeting (MVP Week 1)
  MeetingSession,
  MeetingTranscript,
  MeetingAudioJob,
  MeetingStructuringEvent,
  // Regression testing
  RegressionCorpus,
  // MeetingTemplate is registered via MeetingTemplateModule.forFeature, not globally
  // to avoid synchronize issues in test environments
];
