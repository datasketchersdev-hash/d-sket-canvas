import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Unique, Index } from 'typeorm';

export type AiProvider = 'anthropic' | 'openai' | 'gemini';

/**
 * UserAiKey Entity
 *
 * Stores user-owned AI API keys (BYOK — Bring Your Own Key).
 * API keys are encrypted at rest using AES-256-GCM via EncryptionService.
 *
 * BYOK users are exempt from the monthly AI usage cap (50 req/month).
 *
 * NOTE: Constraint/index names must match the migration DDL exactly
 * to avoid TypeORM schema-sync drift.
 */
@Entity('user_ai_keys')
@Unique('uq_user_ai_keys_user_provider', ['userId', 'provider'])
@Index('idx_user_ai_keys_user_id', ['userId'])
@Index('idx_user_ai_keys_user_provider_active', ['userId', 'provider'], {
  where: '"is_active" = true',
})
export class UserAiKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 20 })
  provider: AiProvider;

  /** AES-256-GCM encrypted API key — format: base64(iv):base64(authTag):base64(ciphertext) */
  @Column({ type: 'text', name: 'encrypted_key' })
  encryptedKey: string;

  @Column({ default: true, name: 'is_active' })
  isActive: boolean;

  /** #59: Priority for provider selection (lower = higher priority) */
  @Column({ type: 'int', default: 0 })
  priority: number;

  /** #59: Cooldown seconds after a failure before retrying this key */
  @Column({ type: 'int', default: 0, name: 'cooldown_seconds' })
  cooldownSeconds: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
