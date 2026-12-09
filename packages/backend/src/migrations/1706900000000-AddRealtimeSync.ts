import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration to add real-time synchronization tables
 *
 * Creates the following tables:
 * - canvas_operations: Operation log for sync and conflict resolution
 * - canvas_sessions: Track active editing sessions
 * - operation_conflicts: Record conflicts for analysis
 *
 * Updates:
 * - canvases: Add lastSyncedAt column
 *
 * Includes:
 * - ENUMs for operation types, status, conflict types, resolution strategies
 * - Foreign key constraints with appropriate cascade rules
 * - Optimized indexes for real-time queries
 * - Database functions for version management
 * - Cleanup functions for old operations
 */
export class AddRealtimeSync1706900000000 implements MigrationInterface {
  name = 'AddRealtimeSync1706900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUMS
    // ==========================================

    // Operation type enum
    await queryRunner.query(`
      CREATE TYPE "operation_type_enum" AS ENUM (
        'node:create',
        'node:update',
        'node:delete',
        'node:move',
        'edge:create',
        'edge:update',
        'edge:delete',
        'canvas:update',
        'batch'
      )
    `);

    // Operation status enum
    await queryRunner.query(`
      CREATE TYPE "operation_status_enum" AS ENUM (
        'pending',
        'applied',
        'conflicted',
        'rejected'
      )
    `);

    // Conflict type enum
    await queryRunner.query(`
      CREATE TYPE "conflict_type_enum" AS ENUM (
        'concurrent_edit',
        'delete_update',
        'parent_deleted',
        'version_mismatch'
      )
    `);

    // Resolution strategy enum
    await queryRunner.query(`
      CREATE TYPE "resolution_strategy_enum" AS ENUM (
        'last_write_wins',
        'first_write_wins',
        'merge',
        'user_resolved',
        'auto_transformed'
      )
    `);

    // ==========================================
    // UPDATE CANVASES TABLE
    // ==========================================
    await queryRunner.query(`
      ALTER TABLE "canvases"
      ADD COLUMN "lastSyncedAt" TIMESTAMP WITH TIME ZONE
    `);

    // Update version default to 1 if not already
    await queryRunner.query(`
      ALTER TABLE "canvases"
      ALTER COLUMN "version" SET DEFAULT 1
    `);

    // ==========================================
    // CREATE CANVAS_OPERATIONS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "canvas_operations" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "type" "operation_type_enum" NOT NULL,
        "targetId" VARCHAR(100),
        "data" JSONB NOT NULL,
        "version" INTEGER NOT NULL,
        "baseVersion" INTEGER,
        "status" "operation_status_enum" DEFAULT 'applied' NOT NULL,
        "transformedFrom" UUID,
        "clientId" VARCHAR(100),
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_canvas_operations_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_operations_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    // Canvas operations indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_co_canvasId" ON "canvas_operations" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_co_userId" ON "canvas_operations" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_co_type" ON "canvas_operations" ("type")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_co_status" ON "canvas_operations" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_co_createdAt" ON "canvas_operations" ("createdAt")
    `);

    // Composite indexes for real-time queries
    await queryRunner.query(`
      CREATE INDEX "IDX_co_canvas_version"
      ON "canvas_operations" ("canvasId", "version" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_co_canvas_created"
      ON "canvas_operations" ("canvasId", "createdAt" DESC)
    `);

    // Partial index for deduplication
    await queryRunner.query(`
      CREATE INDEX "IDX_co_client_dedup"
      ON "canvas_operations" ("canvasId", "clientId")
      WHERE "clientId" IS NOT NULL
    `);

    // GIN index for JSONB data column
    await queryRunner.query(`
      CREATE INDEX "IDX_co_data_gin"
      ON "canvas_operations" USING GIN ("data" jsonb_path_ops)
    `);

    // ==========================================
    // CREATE CANVAS_SESSIONS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "canvas_sessions" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "socketId" VARCHAR(100) NOT NULL,
        "cursorColor" VARCHAR(7) NOT NULL,
        "lastCursorPosition" JSONB,
        "lastViewport" JSONB,
        "selectedNodes" TEXT,
        "selectedEdges" TEXT,
        "isActive" BOOLEAN DEFAULT true NOT NULL,
        "joinedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "lastActiveAt" TIMESTAMP WITH TIME ZONE,
        "leftAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_canvas_sessions_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_sessions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Canvas sessions indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_cs_canvasId" ON "canvas_sessions" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_cs_userId" ON "canvas_sessions" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_cs_socketId" ON "canvas_sessions" ("socketId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_cs_isActive" ON "canvas_sessions" ("isActive")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_cs_lastActiveAt" ON "canvas_sessions" ("lastActiveAt")
    `);

    // Partial indexes for active sessions
    await queryRunner.query(`
      CREATE INDEX "IDX_cs_canvas_active"
      ON "canvas_sessions" ("canvasId")
      WHERE "isActive" = true
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_cs_user_active"
      ON "canvas_sessions" ("userId")
      WHERE "isActive" = true
    `);

    // ==========================================
    // CREATE OPERATION_CONFLICTS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "operation_conflicts" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "localOperationId" UUID NOT NULL,
        "remoteOperationId" UUID NOT NULL,
        "conflictType" "conflict_type_enum" NOT NULL,
        "resolution" "resolution_strategy_enum" NOT NULL,
        "resolutionData" JSONB,
        "resolvedBy" UUID,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "resolvedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_operation_conflicts_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_operation_conflicts_local_op" FOREIGN KEY ("localOperationId")
          REFERENCES "canvas_operations"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_operation_conflicts_remote_op" FOREIGN KEY ("remoteOperationId")
          REFERENCES "canvas_operations"("id") ON DELETE SET NULL
      )
    `);

    // Operation conflicts indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_oc_canvasId" ON "operation_conflicts" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_oc_conflictType" ON "operation_conflicts" ("conflictType")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_oc_resolution" ON "operation_conflicts" ("resolution")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_oc_createdAt" ON "operation_conflicts" ("createdAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_oc_resolvedAt" ON "operation_conflicts" ("resolvedAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_oc_canvas_created"
      ON "operation_conflicts" ("canvasId", "createdAt" DESC)
    `);

    // GIN index for resolution data
    await queryRunner.query(`
      CREATE INDEX "IDX_oc_resolutionData_gin"
      ON "operation_conflicts" USING GIN ("resolutionData" jsonb_path_ops)
    `);

    // ==========================================
    // FUNCTION: Get next canvas version atomically
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_next_canvas_version(p_canvas_id UUID)
      RETURNS INTEGER AS $$
      DECLARE
        v_version INTEGER;
      BEGIN
        UPDATE canvases
        SET version = version + 1,
            "updatedAt" = NOW(),
            "lastSyncedAt" = NOW()
        WHERE id = p_canvas_id
        RETURNING version INTO v_version;

        RETURN v_version;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Cleanup old operations
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_canvas_operations(p_days INTEGER DEFAULT 30)
      RETURNS INTEGER AS $$
      DECLARE
        v_deleted INTEGER;
      BEGIN
        WITH deleted AS (
          DELETE FROM canvas_operations
          WHERE "createdAt" < NOW() - (p_days || ' days')::INTERVAL
          AND status = 'applied'
          RETURNING id
        )
        SELECT COUNT(*) INTO v_deleted FROM deleted;

        RETURN v_deleted;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Get active canvas participants
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_canvas_participants(p_canvas_id UUID)
      RETURNS TABLE(
        user_id UUID,
        user_name VARCHAR(100),
        cursor_color VARCHAR(7),
        cursor_position JSONB,
        selected_nodes TEXT,
        joined_at TIMESTAMPTZ
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          cs."userId",
          u.name,
          cs."cursorColor",
          cs."lastCursorPosition",
          cs."selectedNodes",
          cs."joinedAt"
        FROM canvas_sessions cs
        JOIN users u ON u.id = cs."userId"
        WHERE cs."canvasId" = p_canvas_id
          AND cs."isActive" = true
        ORDER BY cs."joinedAt";
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Cleanup inactive sessions
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_inactive_sessions(p_inactive_minutes INTEGER DEFAULT 30)
      RETURNS INTEGER AS $$
      DECLARE
        v_updated INTEGER;
      BEGIN
        WITH updated AS (
          UPDATE canvas_sessions
          SET
            "isActive" = false,
            "leftAt" = NOW()
          WHERE "isActive" = true
            AND "lastActiveAt" < NOW() - (p_inactive_minutes || ' minutes')::INTERVAL
          RETURNING id
        )
        SELECT COUNT(*) INTO v_updated FROM updated;

        RETURN v_updated;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Record operation with version
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION record_canvas_operation(
        p_canvas_id UUID,
        p_user_id UUID,
        p_type "operation_type_enum",
        p_target_id VARCHAR(100),
        p_data JSONB,
        p_base_version INTEGER DEFAULT NULL,
        p_client_id VARCHAR(100) DEFAULT NULL
      ) RETURNS TABLE(
        operation_id UUID,
        new_version INTEGER
      ) AS $$
      DECLARE
        v_operation_id UUID;
        v_new_version INTEGER;
      BEGIN
        -- Get next version atomically
        v_new_version := get_next_canvas_version(p_canvas_id);

        -- Insert operation
        INSERT INTO canvas_operations (
          "canvasId",
          "userId",
          "type",
          "targetId",
          "data",
          "version",
          "baseVersion",
          "clientId",
          "status"
        )
        VALUES (
          p_canvas_id,
          p_user_id,
          p_type,
          p_target_id,
          p_data,
          v_new_version,
          p_base_version,
          p_client_id,
          'applied'
        )
        RETURNING id INTO v_operation_id;

        RETURN QUERY SELECT v_operation_id, v_new_version;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Get operations since version
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_operations_since(
        p_canvas_id UUID,
        p_since_version INTEGER,
        p_limit INTEGER DEFAULT 100
      ) RETURNS SETOF canvas_operations AS $$
      BEGIN
        RETURN QUERY
        SELECT *
        FROM canvas_operations
        WHERE "canvasId" = p_canvas_id
          AND version > p_since_version
          AND status = 'applied'
        ORDER BY version ASC
        LIMIT p_limit;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Check for duplicate operation
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION is_duplicate_operation(
        p_canvas_id UUID,
        p_client_id VARCHAR(100)
      ) RETURNS BOOLEAN AS $$
      DECLARE
        v_exists BOOLEAN;
      BEGIN
        SELECT EXISTS(
          SELECT 1
          FROM canvas_operations
          WHERE "canvasId" = p_canvas_id
            AND "clientId" = p_client_id
        ) INTO v_exists;

        RETURN v_exists;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Assign cursor color
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION assign_cursor_color(p_canvas_id UUID, p_user_id UUID)
      RETURNS VARCHAR(7) AS $$
      DECLARE
        v_colors VARCHAR(7)[] := ARRAY[
          '#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6',
          '#3B82F6', '#8B5CF6', '#EC4899', '#6366F1', '#84CC16'
        ];
        v_used_colors VARCHAR(7)[];
        v_color VARCHAR(7);
      BEGIN
        -- Get colors currently in use for this canvas
        SELECT ARRAY_AGG("cursorColor")
        INTO v_used_colors
        FROM canvas_sessions
        WHERE "canvasId" = p_canvas_id
          AND "isActive" = true
          AND "userId" != p_user_id;

        -- Find first available color
        FOREACH v_color IN ARRAY v_colors
        LOOP
          IF v_used_colors IS NULL OR NOT (v_color = ANY(v_used_colors)) THEN
            RETURN v_color;
          END IF;
        END LOOP;

        -- If all colors are used, return a random one
        RETURN v_colors[1 + FLOOR(RANDOM() * 10)::INTEGER];
      END;
      $$ LANGUAGE plpgsql
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS assign_cursor_color(UUID, UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS is_duplicate_operation(UUID, VARCHAR)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_operations_since(UUID, INTEGER, INTEGER)`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS record_canvas_operation(UUID, UUID, "operation_type_enum", VARCHAR, JSONB, INTEGER, VARCHAR)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_inactive_sessions(INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_canvas_participants(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_canvas_operations(INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_next_canvas_version(UUID)`);

    // Drop tables in reverse order (respecting foreign keys)
    await queryRunner.query(`DROP TABLE IF EXISTS "operation_conflicts" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_sessions" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_operations" CASCADE`);

    // Drop column from canvases
    await queryRunner.query(`
      ALTER TABLE "canvases"
      DROP COLUMN IF EXISTS "lastSyncedAt"
    `);

    // Drop enums
    await queryRunner.query(`DROP TYPE IF EXISTS "resolution_strategy_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "conflict_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "operation_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "operation_type_enum"`);
  }
}
