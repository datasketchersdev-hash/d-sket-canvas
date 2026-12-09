/**
 * Subscription API Client
 * API client for subscription management
 */

import { api } from './client';
// getI18nLocale moved to formatPriceKrw in utils.ts

// Types
export type PlanType = 'free' | 'pro' | 'team' | 'enterprise';
export type BillingInterval = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'expired' | 'paused';

export interface PlanFeatures {
  monthlyCredits: number;
  maxTeamMembers: number;
  maxWorkspaces: number;
  maxCanvasesPerWorkspace: number;
  maxStorageMb: number;
  aiPriority: number;
  realtimeCollaboration: boolean;
  versionHistory: boolean;
  historyRetentionDays: number;
  exportEnabled: boolean;
  apiAccess: boolean;
  customBranding: boolean;
  prioritySupport: boolean;
  ssoEnabled: boolean;
}

export interface SubscriptionPlan {
  id: string;
  type: PlanType;
  name: string;
  description?: string;
  monthlyPriceKrw: number;
  yearlyPriceKrw: number;
  monthlyCredits: number;
  features: PlanFeatures;
  isActive: boolean;
}

export interface Subscription {
  id: string;
  userId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  autoRenew: boolean;
  canceledAt?: string;
  cancelAt?: string;
  trialEnd?: string;
  createdAt: string;
}

export interface SubscriptionWithUsage extends Subscription {
  creditsUsed: number;
  creditsRemaining: number;
  monthlyLimit: number;
  usagePercent: number;
  daysUntilRenewal: number;
}

export interface LandingBetaAccess {
  standardMinutes: number;
  couponMinutes: number;
  validityDays: number;
}

export interface PlansListResponse {
  plans: SubscriptionPlan[];
  paymentsEnabled?: boolean;
  betaAccess?: LandingBetaAccess | null;
}

export interface CreateSubscriptionDto {
  planType: PlanType;
  billingInterval?: BillingInterval;
  promoCode?: string;
  trial?: boolean;
  trialDays?: number;
}

export interface ChangePlanDto {
  newPlanType: PlanType;
  billingInterval?: BillingInterval;
  immediate?: boolean;
}

export interface CancelSubscriptionDto {
  immediate?: boolean;
  reason?: string;
}

/**
 * Get all available subscription plans
 * Public endpoint — no auth required (skipAuth prevents 401→refresh loop for unauthenticated users)
 */
export async function getPlans(signal?: AbortSignal): Promise<PlansListResponse> {
  return api.get<PlansListResponse>('/subscriptions/plans', { skipAuth: true, signal });
}

/**
 * Get current user's subscription
 */
export async function getCurrentSubscription(): Promise<Subscription | null> {
  return api.get<Subscription | null>('/subscriptions/current');
}

/**
 * Get current subscription with usage statistics
 */
export async function getSubscriptionWithUsage(): Promise<SubscriptionWithUsage | null> {
  return api.get<SubscriptionWithUsage | null>('/subscriptions/current/usage');
}

/**
 * Create a new subscription (subscribe to a plan)
 */
export async function createSubscription(dto: CreateSubscriptionDto): Promise<Subscription> {
  return api.post<Subscription>('/subscriptions', dto);
}

/**
 * Change subscription plan
 */
export async function changePlan(dto: ChangePlanDto): Promise<Subscription> {
  return api.post<Subscription>('/subscriptions/change-plan', dto);
}

/**
 * Cancel subscription
 */
export async function cancelSubscription(dto: CancelSubscriptionDto): Promise<Subscription> {
  return api.post<Subscription>('/subscriptions/cancel', dto);
}

/**
 * Reactivate a cancelled subscription
 */
export async function reactivateSubscription(): Promise<Subscription> {
  return api.post<Subscription>('/subscriptions/reactivate');
}

/**
 * Update subscription settings
 */
export async function updateSubscription(dto: { autoRenew?: boolean }): Promise<Subscription> {
  return api.patch<Subscription>('/subscriptions', dto);
}

// #561: Import from utils — single source of truth
import { formatPriceKrw } from '@/lib/utils';
export { formatPriceKrw };

/**
 * Calculate savings for yearly billing
 */
export function calculateYearlySavings(plan: SubscriptionPlan): number {
  const monthlyTotal = plan.monthlyPriceKrw * 12;
  return monthlyTotal - plan.yearlyPriceKrw;
}

/**
 * Calculate savings percentage for yearly billing
 */
export function calculateYearlySavingsPercent(plan: SubscriptionPlan): number {
  if (plan.monthlyPriceKrw === 0) return 0;
  const monthlyTotal = plan.monthlyPriceKrw * 12;
  return Math.round(((monthlyTotal - plan.yearlyPriceKrw) / monthlyTotal) * 100);
}

// ── Trial ──────────────────────────────────────────────────────────────────

export interface TrialStatus {
  canStartTrial: boolean;
  /** undefined when canStartTrial is true */
  reason?: 'already_subscribed' | 'trial_active' | 'trial_used';
  /** Default trial length in days */
  trialDays?: number;
  /** ISO 8601 — populated when reason === 'trial_active' */
  trialEnd?: string;
  /** Populated when reason === 'trial_active' */
  daysRemaining?: number;
}

/**
 * Check whether the current user can start a free Pro trial
 * GET /subscriptions/trial
 */
export async function getTrialStatus(): Promise<TrialStatus> {
  return api.get<TrialStatus>('/subscriptions/trial');
}

/**
 * Start a free Pro trial (7 or 14 days, default 14)
 * POST /subscriptions/trial
 * Throws ApiError 409 if trial was already used or is active
 */
export async function startTrial(trialDays?: 7 | 14): Promise<Subscription> {
  return api.post<Subscription>('/subscriptions/trial', trialDays ? { trialDays } : {});
}

// Export API namespace
export const subscriptionApi = {
  getPlans,
  getCurrent: getCurrentSubscription,
  getWithUsage: getSubscriptionWithUsage,
  create: createSubscription,
  changePlan,
  cancel: cancelSubscription,
  reactivate: reactivateSubscription,
  update: updateSubscription,
  getTrialStatus,
  startTrial,
  formatPriceKrw,
  calculateYearlySavings,
  calculateYearlySavingsPercent,
};
