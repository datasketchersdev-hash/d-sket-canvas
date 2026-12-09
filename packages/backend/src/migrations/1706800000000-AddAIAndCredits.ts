import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration to add AI generation and credit system tables
 *
 * Creates the following tables:
 * - credits: User credit balances
 * - credit_transactions: Credit movement audit trail
 * - ai_prompts: AI generation request history
 * - ai_providers: AI provider configurations (admin)
 *
 * Includes:
 * - ENUMs for transaction types, generation status, diagram types
 * - Foreign key constraints with appropriate cascade rules
 * - Composite indexes for common query patterns
 * - Database trigger for auto-creating credit records
 * - Database function for atomic credit deduction
 */
export class AddAIAndCredits1706800000000 implements MigrationInterface {
  name = 'AddAIAndCredits1706800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUMS
    // ==========================================

    // Transaction type enum
    await queryRunner.query(`
      CREATE TYPE "transaction_type_enum" AS ENUM (
        'purchase',
        'usage',
        'bonus',
        'refund',
        'expiry',
        'adjustment'
      )
    `);

    // Generation status enum
    await queryRunner.query(`
      CREATE TYPE "generation_status_enum" AS ENUM (
        'pending',
        'processing',
        'completed',
        'failed',
        'cancelled'
      )
    `);

    // Diagram type enum
    await queryRunner.query(`
      CREATE TYPE "diagram_type_enum" AS ENUM (
        'mindmap',
        'flowchart',
        'architecture',
        'timeline',
        'orgchart'
      )
    `);

    // ==========================================
    // CREATE CREDITS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "credits" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "userId" UUID NOT NULL,
        "balance" INTEGER DEFAULT 100 NOT NULL,
        "lifetimeEarned" INTEGER DEFAULT 0 NOT NULL,
        "lifetimeSpent" INTEGER DEFAULT 0 NOT NULL,
        "lastTopUpAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_credits_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Credits indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_credits_userId" ON "credits" ("userId")
    `);

    // ==========================================
    // CREATE CREDIT_TRANSACTIONS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "credit_transactions" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "userId" UUID NOT NULL,
        "type" "transaction_type_enum" NOT NULL,
        "amount" INTEGER NOT NULL,
        "balanceAfter" INTEGER NOT NULL,
        "description" VARCHAR(500) NOT NULL,
        "metadata" JSONB,
        "relatedEntityId" UUID,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_credit_transactions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Credit transactions indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_ct_userId_createdAt"
      ON "credit_transactions" ("userId", "createdAt" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ct_type" ON "credit_transactions" ("type")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ct_relatedEntityId"
      ON "credit_transactions" ("relatedEntityId")
      WHERE "relatedEntityId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ct_createdAt" ON "credit_transactions" ("createdAt")
    `);

    // GIN index for metadata queries
    await queryRunner.query(`
      CREATE INDEX "IDX_ct_metadata_gin"
      ON "credit_transactions" USING GIN ("metadata" jsonb_path_ops)
    `);

    // ==========================================
    // CREATE AI_PROMPTS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "ai_prompts" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "userId" UUID NOT NULL,
        "canvasId" UUID,
        "prompt" TEXT NOT NULL,
        "diagramType" "diagram_type_enum" NOT NULL,
        "options" JSONB,
        "status" "generation_status_enum" DEFAULT 'pending' NOT NULL,
        "result" JSONB,
        "provider" VARCHAR(50) DEFAULT 'claude' NOT NULL,
        "inputTokens" INTEGER DEFAULT 0 NOT NULL,
        "outputTokens" INTEGER DEFAULT 0 NOT NULL,
        "creditsUsed" INTEGER DEFAULT 0 NOT NULL,
        "durationMs" INTEGER DEFAULT 0 NOT NULL,
        "errorMessage" TEXT,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_ai_prompts_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ai_prompts_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE SET NULL
      )
    `);

    // AI prompts indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_ap_userId_createdAt"
      ON "ai_prompts" ("userId", "createdAt" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_canvasId"
      ON "ai_prompts" ("canvasId")
      WHERE "canvasId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_status" ON "ai_prompts" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_diagramType" ON "ai_prompts" ("diagramType")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_createdAt" ON "ai_prompts" ("createdAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_provider" ON "ai_prompts" ("provider")
    `);

    // GIN indexes for JSONB columns
    await queryRunner.query(`
      CREATE INDEX "IDX_ap_options_gin"
      ON "ai_prompts" USING GIN ("options" jsonb_path_ops)
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ap_result_gin"
      ON "ai_prompts" USING GIN ("result" jsonb_path_ops)
    `);

    // ==========================================
    // CREATE AI_PROVIDERS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "ai_providers" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "name" VARCHAR(50) NOT NULL,
        "displayName" VARCHAR(100) NOT NULL,
        "isEnabled" BOOLEAN DEFAULT true NOT NULL,
        "priority" INTEGER DEFAULT 0 NOT NULL,
        "config" JSONB,
        "creditMultiplier" DECIMAL(10, 4) DEFAULT 1.0 NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
      )
    `);

    // AI providers indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_aip_name" ON "ai_providers" ("name")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_aip_isEnabled_priority"
      ON "ai_providers" ("isEnabled", "priority")
    `);

    // ==========================================
    // AUTO-UPDATE updatedAt TRIGGER FOR NEW TABLES
    // ==========================================
    const newTables = ['credits', 'ai_providers'];
    for (const table of newTables) {
      await queryRunner.query(`
        CREATE TRIGGER "update_${table}_updated_at"
        BEFORE UPDATE ON "${table}"
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column()
      `);
    }

    // ==========================================
    // TRIGGER: Auto-create credit record for new users
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION create_user_credits()
      RETURNS TRIGGER AS $$
      BEGIN
        INSERT INTO credits ("id", "userId", "balance", "lifetimeEarned", "createdAt", "updatedAt")
        VALUES (gen_random_uuid(), NEW.id, 100, 100, NOW(), NOW());
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      CREATE TRIGGER trigger_create_user_credits
      AFTER INSERT ON users
      FOR EACH ROW EXECUTE FUNCTION create_user_credits()
    `);

    // ==========================================
    // FUNCTION: Safe credit deduction with locking
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION deduct_credits(
        p_user_id UUID,
        p_amount INTEGER,
        p_description TEXT,
        p_metadata JSONB DEFAULT NULL,
        p_related_entity_id UUID DEFAULT NULL
      ) RETURNS TABLE(success BOOLEAN, new_balance INTEGER, transaction_id UUID) AS $$
      DECLARE
        v_current_balance INTEGER;
        v_new_balance INTEGER;
        v_transaction_id UUID;
      BEGIN
        -- Lock the credit row for update
        SELECT balance INTO v_current_balance
        FROM credits
        WHERE "userId" = p_user_id
        FOR UPDATE;

        -- Check if user has credit record
        IF v_current_balance IS NULL THEN
          RETURN QUERY SELECT FALSE, 0, NULL::UUID;
          RETURN;
        END IF;

        -- Check if user has sufficient balance
        IF v_current_balance < p_amount THEN
          RETURN QUERY SELECT FALSE, v_current_balance, NULL::UUID;
          RETURN;
        END IF;

        -- Calculate new balance
        v_new_balance := v_current_balance - p_amount;
        v_transaction_id := gen_random_uuid();

        -- Update credit balance
        UPDATE credits
        SET
          balance = v_new_balance,
          "lifetimeSpent" = "lifetimeSpent" + p_amount,
          "updatedAt" = NOW()
        WHERE "userId" = p_user_id;

        -- Record transaction
        INSERT INTO credit_transactions (
          "id",
          "userId",
          "type",
          "amount",
          "balanceAfter",
          "description",
          "metadata",
          "relatedEntityId",
          "createdAt"
        )
        VALUES (
          v_transaction_id,
          p_user_id,
          'usage',
          -p_amount,
          v_new_balance,
          p_description,
          p_metadata,
          p_related_entity_id,
          NOW()
        );

        RETURN QUERY SELECT TRUE, v_new_balance, v_transaction_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Add credits (purchase, bonus, refund)
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION add_credits(
        p_user_id UUID,
        p_amount INTEGER,
        p_type "transaction_type_enum",
        p_description TEXT,
        p_metadata JSONB DEFAULT NULL,
        p_related_entity_id UUID DEFAULT NULL
      ) RETURNS TABLE(success BOOLEAN, new_balance INTEGER, transaction_id UUID) AS $$
      DECLARE
        v_current_balance INTEGER;
        v_new_balance INTEGER;
        v_transaction_id UUID;
      BEGIN
        -- Lock the credit row for update
        SELECT balance INTO v_current_balance
        FROM credits
        WHERE "userId" = p_user_id
        FOR UPDATE;

        -- Check if user has credit record
        IF v_current_balance IS NULL THEN
          RETURN QUERY SELECT FALSE, 0, NULL::UUID;
          RETURN;
        END IF;

        -- Calculate new balance
        v_new_balance := v_current_balance + p_amount;
        v_transaction_id := gen_random_uuid();

        -- Update credit balance
        UPDATE credits
        SET
          balance = v_new_balance,
          "lifetimeEarned" = "lifetimeEarned" + p_amount,
          "lastTopUpAt" = CASE WHEN p_type IN ('purchase', 'bonus') THEN NOW() ELSE "lastTopUpAt" END,
          "updatedAt" = NOW()
        WHERE "userId" = p_user_id;

        -- Record transaction
        INSERT INTO credit_transactions (
          "id",
          "userId",
          "type",
          "amount",
          "balanceAfter",
          "description",
          "metadata",
          "relatedEntityId",
          "createdAt"
        )
        VALUES (
          v_transaction_id,
          p_user_id,
          p_type,
          p_amount,
          v_new_balance,
          p_description,
          p_metadata,
          p_related_entity_id,
          NOW()
        );

        RETURN QUERY SELECT TRUE, v_new_balance, v_transaction_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // SEED: Default AI providers
    // ==========================================
    await queryRunner.query(`
      INSERT INTO "ai_providers" ("id", "name", "displayName", "isEnabled", "priority", "config", "creditMultiplier")
      VALUES
        (
          gen_random_uuid(),
          'claude',
          'Claude (Anthropic)',
          true,
          0,
          '{"model": "claude-sonnet-4-20250514", "maxTokens": 4096, "temperature": 0.7, "rateLimit": {"requestsPerMinute": 60, "tokensPerMinute": 100000}}'::jsonb,
          1.0
        ),
        (
          gen_random_uuid(),
          'openai',
          'GPT-4 (OpenAI)',
          false,
          10,
          '{"model": "gpt-4-turbo-preview", "maxTokens": 4096, "temperature": 0.7, "rateLimit": {"requestsPerMinute": 60, "tokensPerMinute": 90000}}'::jsonb,
          1.2
        ),
        (
          gen_random_uuid(),
          'gemini',
          'Gemini (Google)',
          false,
          20,
          '{"model": "gemini-pro", "maxTokens": 4096, "temperature": 0.7, "rateLimit": {"requestsPerMinute": 60, "tokensPerMinute": 80000}}'::jsonb,
          0.8
        )
    `);

    // ==========================================
    // CREATE CREDIT RECORDS FOR EXISTING USERS
    // ==========================================
    await queryRunner.query(`
      INSERT INTO credits ("id", "userId", "balance", "lifetimeEarned", "createdAt", "updatedAt")
      SELECT gen_random_uuid(), u.id, 100, 100, NOW(), NOW()
      FROM users u
      WHERE NOT EXISTS (
        SELECT 1 FROM credits c WHERE c."userId" = u.id
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop triggers
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trigger_create_user_credits ON users
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "update_credits_updated_at" ON "credits"
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "update_ai_providers_updated_at" ON "ai_providers"
    `);

    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS create_user_credits()`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS deduct_credits(UUID, INTEGER, TEXT, JSONB, UUID)`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS add_credits(UUID, INTEGER, "transaction_type_enum", TEXT, JSONB, UUID)`,
    );

    // Drop tables in reverse order (respecting foreign keys)
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_providers" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_prompts" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "credit_transactions" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "credits" CASCADE`);

    // Drop enums
    await queryRunner.query(`DROP TYPE IF EXISTS "diagram_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "generation_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "transaction_type_enum"`);
  }
}
