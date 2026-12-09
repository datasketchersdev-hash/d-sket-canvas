import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: Create user_ai_keys table for BYOK (Bring Your Own Key) feature
 *
 * AI-BYOK-001:
 * - Stores user-owned AI API keys (encrypted at rest with AES-256-GCM)
 * - One key per (user_id, provider) — UNIQUE constraint
 * - BYOK users are exempt from the monthly AI usage cap (50 req/month)
 *
 * Supported providers: anthropic | openai | gemini
 */
export class CreateUserAiKeysTable1707900000000 implements MigrationInterface {
  name = 'CreateUserAiKeysTable1707900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE user_ai_keys (
        id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id       VARCHAR     NOT NULL,
        provider      VARCHAR(20) NOT NULL,
        encrypted_key TEXT        NOT NULL,
        is_active     BOOLEAN     NOT NULL DEFAULT true,
        created_at    TIMESTAMP   NOT NULL DEFAULT now(),
        CONSTRAINT uq_user_ai_keys_user_provider UNIQUE (user_id, provider)
      )
    `);

    await queryRunner.query(`
      CREATE INDEX idx_user_ai_keys_user_id ON user_ai_keys (user_id)
    `);

    await queryRunner.query(`
      CREATE INDEX idx_user_ai_keys_user_provider_active
        ON user_ai_keys (user_id, provider)
        WHERE is_active = true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_user_ai_keys_user_provider_active`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_user_ai_keys_user_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS user_ai_keys`);
  }
}
