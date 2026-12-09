/**
 * D-Sket Canvas - Migration Exports
 *
 * This file exports all TypeORM migrations for the application.
 * Migrations are executed in order based on their timestamp prefix.
 *
 * Naming convention: {timestamp}-{PascalCaseName}.ts
 * Example: 1706500000000-InitialSchema.ts
 *
 * @example
 * ```typescript
 * import { migrations } from './migrations';
 *
 * const dataSource = new DataSource({
 *   // ... other options
 *   migrations,
 * });
 * ```
 */

import { InitialSchema1706500000000 } from './1706500000000-InitialSchema';
import { AddAuthTables1706600000000 } from './1706600000000-AddAuthTables';
import { AddCanvasHistory1706700000000 } from './1706700000000-AddCanvasHistory';
import { AddAIAndCredits1706800000000 } from './1706800000000-AddAIAndCredits';
import { AddRealtimeSync1706900000000 } from './1706900000000-AddRealtimeSync';
import { AddUndoRedoTables1707000000000 } from './1707000000000-AddUndoRedoTables';
import { AddPermissionsAndSharing1707100000000 } from './1707100000000-AddPermissionsAndSharing';
import { AddWorkspaceFolderEnhancements1707200000000 } from './1707200000000-AddWorkspaceFolderEnhancements';
import { AddExportImportSchema1707300000000 } from './1707300000000-AddExportImportSchema';
import { PerformanceIndexOptimization1707400000000 } from './1707400000000-PerformanceIndexOptimization';
import { AddFilesAndThumbnails1707500000000 } from './1707500000000-AddFilesAndThumbnails';
import { AddCommentsAndNotifications1707600000000 } from './1707600000000-AddCommentsAndNotifications';
import { AddSubscriptionAndPayment1707700000000 } from './1707700000000-AddSubscriptionAndPayment';
import { Sprint12PerformanceOptimization1707800000000 } from './1707800000000-Sprint12PerformanceOptimization';
import { CreateUserAiKeysTable1707900000000 } from './1707900000000-CreateUserAiKeysTable';
import { AlterUserAvatarToText1741680000000 } from './1741680000000-AlterUserAvatarToText';
import { CreateCanvasTemplatesTable1773600000000 } from './1773600000000-CreateCanvasTemplatesTable';
import { CreateMeetingTables1743091200000 } from './1743091200000-CreateMeetingTables';
import { AddUserAiKeyPriorityCooldown1743177600000 } from './1743177600000-AddUserAiKeyPriorityCooldown';
import { AddTranscriptSearchVector1743264000000 } from './1743264000000-AddTranscriptSearchVector';
import { AddMeetingDiagramSnapshot1743350400000 } from './1743350400000-AddMeetingDiagramSnapshot';
import { AddReferralSystem1743523200000 } from './1743523200000-AddReferralSystem';
import { AddOnboardingToUser1774742400000 } from './1774742400000-AddOnboardingToUser';
import { AddSpeechLanguageToUsers1775000000000 } from './1775000000000-AddSpeechLanguageToUsers';
import { AddMeetingRecordingUrl1775347200000 } from './1775347200000-AddMeetingRecordingUrl';
import { AddMeetingSessionsCompositeIndex1775520000000 } from './1775520000000-AddMeetingSessionsCompositeIndex';
import { AddWorkspaceDefaultUniqueIndex1775600000000 } from './1775600000000-AddWorkspaceDefaultUniqueIndex';
import { AddRefreshTokenHashToSessions1775710000000 } from './1775710000000-AddRefreshTokenHashToSessions';
import { AddTeamPlanType1775800000000 } from './1775800000000-AddTeamPlanType';
import { AddMeetingSessionSummary1775900000000 } from './1775900000000-AddMeetingSessionSummary';
import { AddNotificationExpiresAtPartialIndex1775950000000 } from './1775950000000-AddNotificationExpiresAtPartialIndex';
import { CreateMeetingStructuringEvents1776000000000 } from './1776000000000-CreateMeetingStructuringEvents';
import { MaskExistingCardNumbers1776100000000 } from './1776100000000-MaskExistingCardNumbers';
import { AddPaymentVersionAndHistoryArchive1776200000000 } from './1776200000000-AddPaymentVersionAndHistoryArchive';
import { CreateUndoStackEntries1777202288737 } from './1777202288737-CreateUndoStackEntries';
import { CreateRegressionCorpus1778000000000 } from './1778000000000-CreateRegressionCorpus';
import { AddMissingForeignKeyIndexes1778100000000 } from './1778100000000-AddMissingForeignKeyIndexes';
import { AddCreditTransactionReferenceType1778200000000 } from './1778200000000-AddCreditTransactionReferenceType';
import { AddCreditTransactionRuntimeEnumValues1778300000000 } from './1778300000000-AddCreditTransactionRuntimeEnumValues';
import { CreateMeetingAudioJobs1778400000000 } from './1778400000000-CreateMeetingAudioJobs';
import { AddMeetingAgendaDiagram1778500000000 } from './1778500000000-AddMeetingAgendaDiagram';
import { AddMeetingClosingLease1778600000000 } from './1778600000000-AddMeetingClosingLease';
import { AddCanvasBetaAccess1778700000000 } from './1778700000000-AddCanvasBetaAccess';

export const migrations = [
  InitialSchema1706500000000,
  AddAuthTables1706600000000,
  AddCanvasHistory1706700000000,
  AddAIAndCredits1706800000000,
  AddRealtimeSync1706900000000,
  AddUndoRedoTables1707000000000,
  AddPermissionsAndSharing1707100000000,
  AddWorkspaceFolderEnhancements1707200000000,
  AddExportImportSchema1707300000000,
  PerformanceIndexOptimization1707400000000,
  AddFilesAndThumbnails1707500000000,
  AddCommentsAndNotifications1707600000000,
  AddSubscriptionAndPayment1707700000000,
  Sprint12PerformanceOptimization1707800000000,
  CreateUserAiKeysTable1707900000000,
  AlterUserAvatarToText1741680000000,
  CreateCanvasTemplatesTable1773600000000,
  CreateMeetingTables1743091200000,
  AddUserAiKeyPriorityCooldown1743177600000,
  AddTranscriptSearchVector1743264000000,
  AddMeetingDiagramSnapshot1743350400000,
  AddReferralSystem1743523200000,
  AddOnboardingToUser1774742400000,
  AddSpeechLanguageToUsers1775000000000,
  AddMeetingRecordingUrl1775347200000,
  AddMeetingSessionsCompositeIndex1775520000000,
  AddWorkspaceDefaultUniqueIndex1775600000000,
  AddRefreshTokenHashToSessions1775710000000,
  AddTeamPlanType1775800000000,
  AddMeetingSessionSummary1775900000000,
  AddNotificationExpiresAtPartialIndex1775950000000,
  CreateMeetingStructuringEvents1776000000000,
  MaskExistingCardNumbers1776100000000,
  AddPaymentVersionAndHistoryArchive1776200000000,
  CreateUndoStackEntries1777202288737,
  CreateRegressionCorpus1778000000000,
  AddMissingForeignKeyIndexes1778100000000,
  AddCreditTransactionReferenceType1778200000000,
  AddCreditTransactionRuntimeEnumValues1778300000000,
  CreateMeetingAudioJobs1778400000000,
  AddMeetingAgendaDiagram1778500000000,
  AddMeetingClosingLease1778600000000,
  AddCanvasBetaAccess1778700000000,
];

export { InitialSchema1706500000000 };
export { AddAuthTables1706600000000 };
export { AddCanvasHistory1706700000000 };
export { AddAIAndCredits1706800000000 };
export { AddRealtimeSync1706900000000 };
export { AddUndoRedoTables1707000000000 };
export { AddPermissionsAndSharing1707100000000 };
export { AddWorkspaceFolderEnhancements1707200000000 };
export { AddExportImportSchema1707300000000 };
export { PerformanceIndexOptimization1707400000000 };
export { AddFilesAndThumbnails1707500000000 };
export { AddCommentsAndNotifications1707600000000 };
export { AddSubscriptionAndPayment1707700000000 };
export { Sprint12PerformanceOptimization1707800000000 };
export { CreateUserAiKeysTable1707900000000 };
export { AlterUserAvatarToText1741680000000 };
export { CreateCanvasTemplatesTable1773600000000 };
export { CreateMeetingTables1743091200000 };
export { AddUserAiKeyPriorityCooldown1743177600000 };
export { AddTranscriptSearchVector1743264000000 };
export { AddMeetingDiagramSnapshot1743350400000 };
export { AddReferralSystem1743523200000 };
export { AddOnboardingToUser1774742400000 };
export { AddSpeechLanguageToUsers1775000000000 };
export { AddMeetingRecordingUrl1775347200000 };
export { AddMeetingSessionsCompositeIndex1775520000000 } from './1775520000000-AddMeetingSessionsCompositeIndex';
export { AddWorkspaceDefaultUniqueIndex1775600000000 } from './1775600000000-AddWorkspaceDefaultUniqueIndex';
export { AddRefreshTokenHashToSessions1775710000000 } from './1775710000000-AddRefreshTokenHashToSessions';
export { AddTeamPlanType1775800000000 } from './1775800000000-AddTeamPlanType';
export { AddMeetingSessionSummary1775900000000 } from './1775900000000-AddMeetingSessionSummary';
export { AddNotificationExpiresAtPartialIndex1775950000000 } from './1775950000000-AddNotificationExpiresAtPartialIndex';
export { CreateMeetingStructuringEvents1776000000000 } from './1776000000000-CreateMeetingStructuringEvents';
export { MaskExistingCardNumbers1776100000000 } from './1776100000000-MaskExistingCardNumbers';
export { AddPaymentVersionAndHistoryArchive1776200000000 } from './1776200000000-AddPaymentVersionAndHistoryArchive';
export { CreateUndoStackEntries1777202288737 } from './1777202288737-CreateUndoStackEntries';
export { CreateRegressionCorpus1778000000000 } from './1778000000000-CreateRegressionCorpus';
export { AddMissingForeignKeyIndexes1778100000000 } from './1778100000000-AddMissingForeignKeyIndexes';
export { AddCreditTransactionReferenceType1778200000000 } from './1778200000000-AddCreditTransactionReferenceType';
export { AddCreditTransactionRuntimeEnumValues1778300000000 } from './1778300000000-AddCreditTransactionRuntimeEnumValues';
export { CreateMeetingAudioJobs1778400000000 } from './1778400000000-CreateMeetingAudioJobs';
export { AddMeetingAgendaDiagram1778500000000 } from './1778500000000-AddMeetingAgendaDiagram';
export { AddMeetingClosingLease1778600000000 } from './1778600000000-AddMeetingClosingLease';
export { AddCanvasBetaAccess1778700000000 } from './1778700000000-AddCanvasBetaAccess';
