import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
  Check,
} from 'typeorm';
import { Subscription, BillingInterval } from './subscription.entity';

// Re-export BillingInterval for backward compatibility
export { BillingInterval };

/**
 * Plan type enum
 */
export enum PlanType {
  FREE = 'free',
  PRO = 'pro',
  TEAM = 'team',
  ENTERPRISE = 'enterprise',
}

/**
 * Plan features configuration
 */
export interface PlanFeatures {
  /** Monthly credit allocation */
  monthlyCredits: number;
  /** Maximum team members */
  maxTeamMembers: number;
  /** Maximum workspaces */
  maxWorkspaces: number;
  /** Maximum canvases per workspace */
  maxCanvasesPerWorkspace: number;
  /** Maximum file storage in MB */
  maxStorageMb: number;
  /** AI generation priority (1=lowest, 10=highest) */
  aiPriority: number;
  /** Enable real-time collaboration */
  realtimeCollaboration: boolean;
  /** Enable version history */
  versionHistory: boolean;
  /** Version history retention days */
  historyRetentionDays: number;
  /** Enable export to PDF/PNG */
  exportEnabled: boolean;
  /** Enable API access */
  apiAccess: boolean;
  /** Enable custom branding */
  customBranding: boolean;
  /** Priority support */
  prioritySupport: boolean;
  /** SSO authentication */
  ssoEnabled: boolean;
}

/**
 * SubscriptionPlan entity defining available subscription tiers
 *
 * This entity stores the configuration for each subscription plan:
 * - Free: Basic features with limited credits
 * - Pro: Enhanced features for individuals and small teams
 * - Enterprise: Full features for organizations
 *
 * @remarks
 * - Plans are seeded during application initialization
 * - Prices are stored in KRW (Korean Won)
 * - Features are stored as JSONB for flexibility
 */
@Entity('subscription_plans')
@Index(['type'], { unique: true })
@Index(['isActive'])
@Check('"monthlyPriceKrw" >= 0')
@Check('"yearlyPriceKrw" >= 0')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Plan type identifier
   */
  @Column({ type: 'enum', enum: PlanType })
  type: PlanType;

  /**
   * Display name for the plan
   */
  @Column('varchar', { length: 100 })
  name: string;

  /**
   * Plan description
   */
  @Column('text', { nullable: true })
  description: string | null;

  /**
   * Monthly price in KRW (0 for free plan)
   */
  @Column('integer', { default: 0 })
  monthlyPriceKrw: number;

  /**
   * Yearly price in KRW (discounted)
   */
  @Column('integer', { default: 0 })
  yearlyPriceKrw: number;

  /**
   * Monthly credit allocation
   */
  @Column('integer', { default: 100 })
  monthlyCredits: number;

  /**
   * Plan features configuration
   */
  @Column('jsonb')
  features: PlanFeatures;

  /**
   * Whether the plan is currently available for purchase
   */
  @Column('boolean', { default: true })
  isActive: boolean;

  /**
   * Display order for UI
   */
  @Column('integer', { default: 0 })
  displayOrder: number;

  /**
   * Stripe/TossPayments product ID for integration
   */
  @Column('varchar', { length: 255, nullable: true })
  externalProductId: string | null;

  /**
   * Subscriptions using this plan
   */
  @OneToMany(() => Subscription, subscription => subscription.plan)
  subscriptions: Subscription[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}

/**
 * Default plan configurations
 */
export const DEFAULT_PLANS: Omit<
  SubscriptionPlan,
  'id' | 'subscriptions' | 'createdAt' | 'updatedAt'
>[] = [
  {
    type: PlanType.FREE,
    name: 'Free',
    description: 'Get started with basic features',
    monthlyPriceKrw: 0,
    yearlyPriceKrw: 0,
    monthlyCredits: 100,
    features: {
      monthlyCredits: 100,
      maxTeamMembers: 1,
      maxWorkspaces: 1,
      maxCanvasesPerWorkspace: 10,
      maxStorageMb: 100,
      aiPriority: 1,
      realtimeCollaboration: false,
      versionHistory: false,
      historyRetentionDays: 0,
      exportEnabled: true,
      apiAccess: false,
      customBranding: false,
      prioritySupport: false,
      ssoEnabled: false,
    },
    isActive: true,
    displayOrder: 1,
    externalProductId: null,
  },
  {
    type: PlanType.PRO,
    name: 'Pro',
    description: 'Perfect for individuals and small teams',
    monthlyPriceKrw: 19900,
    yearlyPriceKrw: 199000, // ~17% discount
    monthlyCredits: 500,
    features: {
      monthlyCredits: 500,
      maxTeamMembers: 5,
      maxWorkspaces: 5,
      maxCanvasesPerWorkspace: 100,
      maxStorageMb: 5000,
      aiPriority: 5,
      realtimeCollaboration: true,
      versionHistory: true,
      historyRetentionDays: 30,
      exportEnabled: true,
      apiAccess: true,
      customBranding: false,
      prioritySupport: false,
      ssoEnabled: false,
    },
    isActive: true,
    displayOrder: 2,
    externalProductId: null,
  },
  {
    type: PlanType.TEAM,
    name: 'Team',
    description: 'For growing teams that collaborate daily',
    monthlyPriceKrw: 49900,
    yearlyPriceKrw: 499000, // ~17% discount
    monthlyCredits: 1000,
    features: {
      monthlyCredits: 1000,
      maxTeamMembers: 20,
      maxWorkspaces: 20,
      maxCanvasesPerWorkspace: -1, // unlimited
      maxStorageMb: 20000,
      aiPriority: 7,
      realtimeCollaboration: true,
      versionHistory: true,
      historyRetentionDays: 90,
      exportEnabled: true,
      apiAccess: true,
      customBranding: true,
      prioritySupport: true,
      ssoEnabled: false,
    },
    isActive: true,
    displayOrder: 3,
    externalProductId: null,
  },
  {
    type: PlanType.ENTERPRISE,
    name: 'Enterprise',
    description: 'For large teams and organizations',
    monthlyPriceKrw: 99000,
    yearlyPriceKrw: 990000, // ~17% discount
    monthlyCredits: 2000,
    features: {
      monthlyCredits: 2000,
      maxTeamMembers: -1, // unlimited
      maxWorkspaces: -1, // unlimited
      maxCanvasesPerWorkspace: -1, // unlimited
      maxStorageMb: 50000,
      aiPriority: 10,
      realtimeCollaboration: true,
      versionHistory: true,
      historyRetentionDays: 365,
      exportEnabled: true,
      apiAccess: true,
      customBranding: true,
      prioritySupport: true,
      ssoEnabled: true,
    },
    isActive: true,
    displayOrder: 4,
    externalProductId: null,
  },
];
