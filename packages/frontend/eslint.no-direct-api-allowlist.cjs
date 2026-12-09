'use strict';

/**
 * Legacy allowlist for `local/no-direct-api-call-in-component`.
 *
 * Files listed here imported from `lib/api/*` directly *before* the rule was
 * introduced (see GitLab #1170, MVVM roadmap). The rule is disabled for them
 * so CI stays green; the long-term plan is to migrate each file to a
 * ViewModel hook and remove the entry. New violations are NOT allowed —
 * never add files here without explicit reviewer approval.
 *
 * Migration progress is the count of removed entries. When this list is empty,
 * delete this file.
 *
 * Paths are relative to `packages/frontend/`.
 */
module.exports = [
  'src/components/ai/AIChatPanel.tsx',
  'src/components/ai/BYOKStatusBadge.tsx',
  'src/components/ai/ReportModal.tsx',
  'src/components/ai/__tests__/AIGenerateInline.test.tsx',
  'src/components/auth/UserMenu.tsx',
  'src/components/billing/BillingHistory.tsx',
  'src/components/billing/CreditPurchase.tsx',
  'src/components/billing/PricingPlans.tsx',
  'src/components/billing/ProTrialBanner.tsx',
  'src/components/billing/SubscriptionManagement.tsx',
  'src/components/billing/UsageDashboard.tsx',
  'src/components/billing/__tests__/CreditPurchase.test.tsx',
  'src/components/billing/__tests__/SubscriptionManagement.test.tsx',
  'src/components/billing/__tests__/UsageDashboard.test.tsx',
  'src/components/canvas/CanvasCardMenu.tsx',
  'src/components/canvas/CanvasToolbar.tsx',
  'src/components/canvas/TemplatePickerModal.tsx',
  'src/components/canvas/nodes/FileNodeUpload.tsx',
  'src/components/canvas/nodes/LinkNode.tsx',
  'src/components/canvas/useCanvasCardActions.ts',
  'src/components/canvas/useCanvasToolbar.ts',
  'src/components/canvas/useTemplatePickerModal.ts',
  'src/components/comment/CommentItem.tsx',
  'src/components/comment/CommentPanel.tsx',
  'src/components/comment/ReactionPicker.tsx',
  'src/components/export/ImportDialog.tsx',
  'src/components/export/__tests__/ImportDialog.test.tsx',
  'src/components/history/HistoryPreview.tsx',
  'src/components/home/CanvasCard.tsx',
  'src/components/home/useHomeActions.ts',
  'src/components/home/useHomeDnd.ts',
  'src/components/home/useHomeQueries.ts',
  'src/components/landing/useLandingPlans.ts',
  'src/components/meeting/AudioPlayer.tsx',
  'src/components/meeting/DiagramTab.tsx',
  'src/components/meeting/MeetingCard.tsx',
  'src/components/meeting/MeetingEndDialog.tsx',
  'src/components/meeting/MeetingHistoryPanel.tsx',
  'src/components/meeting/MeetingSnapshotDialog.tsx',
  'src/components/meeting/MeetingStartDialog.tsx',
  'src/components/meeting/RelationSuggestionPanel.tsx',
  'src/components/meeting/StructuringTimeline.tsx',
  'src/components/meeting/__tests__/MeetingHistoryPanel.test.tsx',
  'src/components/meeting/__tests__/MeetingStartDialog.test.tsx',
  'src/components/notification/NotificationBell.tsx',
  'src/components/notification/NotificationItem.tsx',
  'src/components/settings/AIKeysSection.tsx',
  'src/components/settings/InviteDashboard.tsx',
  'src/components/settings/TwoFactorSection.tsx',
  'src/components/shared/BillingIntervalToggle.tsx',
  'src/components/shared/PricingCard.tsx',
  'src/components/shared/__tests__/PricingCard.test.tsx',
  'src/components/sharing/InvitePeopleInput.tsx',
  'src/components/sharing/ShareDialog.tsx',
];
