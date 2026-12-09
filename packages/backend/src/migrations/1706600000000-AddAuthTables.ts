import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Authentication tables migration for D-Sket Canvas
 *
 * Creates the following tables:
 * - sessions: User session management with token, user-agent, and IP tracking
 * - refresh_tokens: JWT refresh token storage with rotation and revocation support
 *
 * Features:
 * - UUID primary keys for all tables
 * - Foreign key constraints with CASCADE delete to users table
 * - Optimized indexes for common query patterns:
 *   - Session lookup by token
 *   - Session cleanup by expiration
 *   - Refresh token validation by hash
 *   - Token family tracking for rotation detection
 * - Timestamp columns with timezone support
 *
 * Security considerations:
 * - refresh_tokens.tokenHash stores bcrypt-hashed tokens
 * - refresh_tokens.family enables detection of token reuse attacks
 * - refresh_tokens.revokedAt enables soft-revocation with audit trail
 */
export class AddAuthTables1706600000000 implements MigrationInterface {
  name = 'AddAuthTables1706600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE SESSIONS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "sessions" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "userId" UUID NOT NULL,
        "token" VARCHAR(512) NOT NULL,
        "userAgent" VARCHAR(500),
        "ipAddress" VARCHAR(45),
        "lastActivityAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_sessions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Sessions indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_sessions_userId" ON "sessions" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_sessions_token" ON "sessions" ("token")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_sessions_expiresAt" ON "sessions" ("expiresAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_sessions_userId_expiresAt" ON "sessions" ("userId", "expiresAt")
    `);

    // ==========================================
    // CREATE REFRESH_TOKENS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "userId" UUID NOT NULL,
        "tokenHash" VARCHAR(255) NOT NULL,
        "family" UUID NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "revokedAt" TIMESTAMP WITH TIME ZONE,
        "replacedByTokenId" UUID,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_refresh_tokens_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Refresh tokens indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_userId" ON "refresh_tokens" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_tokenHash" ON "refresh_tokens" ("tokenHash")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_family" ON "refresh_tokens" ("family")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_expiresAt" ON "refresh_tokens" ("expiresAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_userId_family" ON "refresh_tokens" ("userId", "family")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_userId_revokedAt" ON "refresh_tokens" ("userId", "revokedAt")
    `);

    // ==========================================
    // ADD TRIGGERS FOR SESSIONS (no updatedAt column, so no trigger needed)
    // ==========================================
    // Note: Sessions table doesn't have updatedAt column by design
    // as session updates are tracked via lastActivityAt field

    // ==========================================
    // HELPER FUNCTION: Clean up expired sessions
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
      RETURNS INTEGER AS $$
      DECLARE
        deleted_count INTEGER;
      BEGIN
        DELETE FROM sessions WHERE "expiresAt" < NOW();
        GET DIAGNOSTICS deleted_count = ROW_COUNT;
        RETURN deleted_count;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // HELPER FUNCTION: Clean up expired refresh tokens
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_expired_refresh_tokens()
      RETURNS INTEGER AS $$
      DECLARE
        deleted_count INTEGER;
      BEGIN
        DELETE FROM refresh_tokens WHERE "expiresAt" < NOW();
        GET DIAGNOSTICS deleted_count = ROW_COUNT;
        RETURN deleted_count;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // HELPER FUNCTION: Revoke all tokens in a family
    // Used when token reuse is detected (security incident)
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION revoke_token_family(p_family UUID)
      RETURNS INTEGER AS $$
      DECLARE
        revoked_count INTEGER;
      BEGIN
        UPDATE refresh_tokens
        SET "revokedAt" = NOW()
        WHERE family = p_family AND "revokedAt" IS NULL;
        GET DIAGNOSTICS revoked_count = ROW_COUNT;
        RETURN revoked_count;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // HELPER FUNCTION: Revoke all tokens for a user
    // Used for logout-all functionality
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION revoke_all_user_tokens(p_user_id UUID)
      RETURNS INTEGER AS $$
      DECLARE
        revoked_count INTEGER;
      BEGIN
        UPDATE refresh_tokens
        SET "revokedAt" = NOW()
        WHERE "userId" = p_user_id AND "revokedAt" IS NULL;
        GET DIAGNOSTICS revoked_count = ROW_COUNT;
        RETURN revoked_count;
      END;
      $$ LANGUAGE plpgsql
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop helper functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS revoke_all_user_tokens(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS revoke_token_family(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_expired_refresh_tokens()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_expired_sessions()`);

    // Drop tables (indexes are automatically dropped with tables)
    await queryRunner.query(`DROP TABLE IF EXISTS "refresh_tokens" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sessions" CASCADE`);
  }
}
