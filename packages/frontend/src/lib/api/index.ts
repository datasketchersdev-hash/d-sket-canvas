export {
  api,
  apiRequest,
  getAccessToken,
  setAccessToken,
  getRefreshToken,
  setRefreshToken,
  clearTokens,
  ApiError,
} from './client';

export { checkBackendHealth } from './health';

export * as authApi from './auth';
export * as canvasApi from './canvas';
export * as aiApiModule from './ai';
export * as historyApiModule from './history';
export * as folderApiModule from './folder';

// Re-export AI API for convenience
export { aiApi, creditApi, defaultTemplates } from './ai';

// Re-export canvas API functions for convenience
export {
  getCanvases,
  getCanvas,
  createCanvas,
  updateCanvas,
  deleteCanvas,
  duplicateCanvas,
  importCanvas,
  shareCanvas,
  unshareCanvas,
  // #562: getPublicCanvas is the canonical name (was getSharedCanvas pre-#562 rename).
  getPublicCanvas,
} from './canvas';

// JSON Canvas converters live in ./transformers — re-exported from index for convenience.
export {
  toJSONCanvas,
  fromJSONCanvas,
  toJSONCanvasNode,
  fromJSONCanvasNode,
  toJSONCanvasEdge,
  fromJSONCanvasEdge,
} from './transformers';

// Re-export history API for convenience
export { historyApi } from './history';

// Re-export permission API for convenience
export { permissionApi } from './permission';
export * as permissionApiModule from './permission';

// Re-export folder API for convenience
export { folderApi } from './folder';
export {
  createFolder,
  getFolderTree,
  getFolder,
  updateFolder,
  deleteFolder,
  deleteFolderPermanently,
  getFolderChildren,
  getFolderAncestors,
  moveFolder,
  reorderFolder,
  moveCanvasToFolder,
  reorderCanvas,
  searchFolders,
} from './folder';

// Re-export export API for convenience
export { exportApi } from './export';
export {
  exportCanvas as exportCanvasApi,
  getExportSettings,
  saveExportSettings,
  importFromFile,
  importFromJSON,
  validateImport,
  getTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  useTemplate,
  getTemplateCategories,
  getPopularTemplates,
  getMyTemplates,
} from './export';
export * as exportApiModule from './export';

// Re-export file API for convenience
export { fileApi } from './file';
export {
  uploadFile,
  uploadFiles,
  getFile,
  listFiles,
  getDownloadUrl,
  getThumbnail,
  deleteFile,
  isImageFile,
  getFileExtension,
  formatFileSize,
} from './file';
export * as fileApiModule from './file';
export type {
  FileType,
  FileStatus,
  ThumbnailSize,
  FileResponse,
  UploadResponse,
  FileListResponse,
  PresignedUrlResponse,
  ThumbnailResponse,
  UploadOptions,
} from './file';

// Re-export comment API for convenience
export { commentApi, EMOJI_DISPLAY } from './comment';
export {
  createComment,
  getComment,
  getCommentThread,
  listComments,
  updateComment,
  deleteComment,
  resolveComment,
  unresolveComment,
  toggleReaction,
  parseMentions,
  getUnresolvedCount,
} from './comment';
export * as commentApiModule from './comment';
export type {
  CommentTargetType,
  ReactionEmoji,
  CommentPosition,
  CommentListResponse,
  CreateCommentRequest,
  UpdateCommentRequest,
  QueryCommentsRequest,
  CommentResponse,
  CommentThreadResponse,
  ReactionResponse,
} from './comment';

// Re-export notification API for convenience
export { notificationApi, NOTIFICATION_TYPE_CONFIG } from './notification';
export {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markOneAsRead,
  markAllAsRead,
  getNotificationLink,
  formatNotificationTime,
} from './notification';
export * as notificationApiModule from './notification';
export type {
  NotificationType,
  NotificationPriority,
  NotificationData,
  Notification,
  NotificationListResponse,
  QueryNotificationsDto,
  MarkAsReadDto,
  UnreadCountResponse,
} from './notification';

// Re-export subscription API for convenience
export { subscriptionApi } from './subscription';
export {
  getPlans,
  getCurrentSubscription,
  getSubscriptionWithUsage,
  createSubscription,
  changePlan,
  cancelSubscription,
  reactivateSubscription,
  updateSubscription,
  getTrialStatus,
  startTrial,
  formatPriceKrw as formatSubscriptionPrice,
  calculateYearlySavings,
  calculateYearlySavingsPercent,
} from './subscription';
export * as subscriptionApiModule from './subscription';
export type {
  PlanType,
  BillingInterval,
  SubscriptionStatus,
  PlanFeatures,
  SubscriptionPlan,
  Subscription,
  SubscriptionWithUsage,
  PlansListResponse,
  CreateSubscriptionDto,
  ChangePlanDto,
  CancelSubscriptionDto,
  TrialStatus,
} from './subscription';

// Re-export settings API for convenience
// #843: namespace export only — individual named re-exports removed to avoid double exposure
export * as settingsApi from './settings';
export type { ServerSettings, UpdateSettingsRequest } from './settings';

// Re-export meeting history API for convenience
export { meetingHistoryApi, meetingRecordingApi } from './meeting';
export * as meetingApiModule from './meeting';
export type {
  MeetingHistoryItem,
  MeetingHistorySummary,
  MeetingStructuringEvent,
  MeetingSnapshot,
} from './meeting';

// Re-export payment API for convenience
export { paymentApi } from './payment';
export {
  getCreditPackages,
  getClientKey,
  initiatePayment,
  verifyPayment,
  refundPayment,
  getPayment,
  listPayments,
  getBillingSummary,
  formatPriceKrw as formatPaymentPrice,
  getPaymentStatusText,
  getPaymentTypeText,
  getPaymentMethodText,
} from './payment';
export * as paymentApiModule from './payment';
export type {
  PaymentStatus,
  PaymentType,
  PaymentMethod,
  CreditPackage,
  Payment,
  PaymentInitiationResponse,
  PaymentVerificationResponse,
  PaymentListResponse,
  BillingSummary,
  InitiatePaymentDto,
  VerifyPaymentDto,
  RefundRequestDto,
  QueryPaymentsDto,
} from './payment';

// Re-export support API for convenience
// #909: Tawk.to 위젯 설정 조회 (공개 엔드포인트)
export { getSupportConfig } from './support';
export type { SupportConfig } from './support';
