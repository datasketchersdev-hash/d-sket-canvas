import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * Rate limiting configuration for AI provider
 */
export interface ProviderRateLimit {
  /** Maximum requests per minute */
  requestsPerMinute: number;
  /** Maximum tokens per minute */
  tokensPerMinute: number;
  /** Maximum requests per day (optional) */
  requestsPerDay?: number;
}

/**
 * Configuration for AI provider
 */
export interface ProviderConfig {
  /** Model identifier to use */
  model?: string;
  /** Maximum tokens for output */
  maxTokens?: number;
  /** Temperature for generation (0-2) */
  temperature?: number;
  /** Rate limiting settings */
  rateLimit?: ProviderRateLimit;
  /** API endpoint override (for custom deployments) */
  apiEndpoint?: string;
  /** Additional provider-specific options */
  additionalOptions?: Record<string, unknown>;
}

/**
 * AIProvider entity for managing AI provider configurations
 *
 * This entity stores configuration for different AI providers:
 * - Claude (Anthropic)
 * - OpenAI (GPT models)
 * - Gemini (Google)
 * - Custom/self-hosted models
 *
 * @remarks
 * - Used by admin to manage provider settings
 * - Priority determines fallback order
 * - Credit multiplier adjusts cost per provider
 * - Rate limits prevent API abuse
 *
 * @example
 * ```typescript
 * // Get primary provider
 * const provider = await providerRepo.findOne({
 *   where: { isEnabled: true },
 *   order: { priority: 'ASC' }
 * });
 * ```
 */
@Entity('ai_providers')
@Index(['name'], { unique: true })
@Index(['isEnabled', 'priority'])
export class AIProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Unique identifier for the provider
   * @example 'claude', 'openai', 'gemini'
   */
  @Column('varchar', { length: 50 })
  name: string;

  /**
   * Human-readable display name
   * @example 'Claude (Anthropic)', 'GPT-4 (OpenAI)'
   */
  @Column('varchar', { length: 100 })
  displayName: string;

  /**
   * Whether this provider is currently enabled
   * Disabled providers are skipped during selection
   */
  @Column('boolean', { default: true })
  isEnabled: boolean;

  /**
   * Selection priority (lower = higher priority)
   * Used for determining primary provider and fallback order
   */
  @Column('integer', { default: 0 })
  priority: number;

  /**
   * Provider-specific configuration
   */
  @Column('jsonb', { nullable: true })
  config: ProviderConfig | null;

  /**
   * Credit cost multiplier for this provider
   * @example 1.0 = standard, 1.5 = 50% more expensive
   *
   * Used to adjust credit costs based on provider pricing
   */
  @Column('decimal', { precision: 10, scale: 4, default: 1.0 })
  creditMultiplier: number;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}
