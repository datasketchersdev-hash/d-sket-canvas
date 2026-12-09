import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration to add undo/redo optimization tables
 *
 * Creates the following tables:
 * - operation_snapshots: Periodic canvas snapshots for fast reconstruction
 * - undo_stacks: Per-user undo/redo stacks persisted to database
 *
 * Updates:
 * - canvas_operations: Add inverseData column for inverse operations
 *
 * Includes:
 * - ENUM for stack types (undo, redo)
 * - Unique constraints for data integrity
 * - Optimized indexes for snapshot and stack queries
 * - Database functions for snapshot management
 * - Database functions for stack operations
 * - Automatic snapshot creation trigger
 * - Cleanup functions for expired data
 */
export class AddUndoRedoTables1707000000000 implements MigrationInterface {
  name = 'AddUndoRedoTables1707000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUM
    // ==========================================

    // Stack type enum
    await queryRunner.query(`
      CREATE TYPE "stack_type_enum" AS ENUM ('undo', 'redo')
    `);

    // ==========================================
    // UPDATE CANVAS_OPERATIONS TABLE
    // ==========================================

    // Add inverseData column for storing inverse operation data
    await queryRunner.query(`
      ALTER TABLE "canvas_operations"
      ADD COLUMN "inverseData" JSONB
    `);

    // Add index for operations with inverse data
    await queryRunner.query(`
      CREATE INDEX "IDX_co_inverseData_gin"
      ON "canvas_operations" USING GIN ("inverseData" jsonb_path_ops)
      WHERE "inverseData" IS NOT NULL
    `);

    // ==========================================
    // CREATE OPERATION_SNAPSHOTS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "operation_snapshots" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "version" INTEGER NOT NULL,
        "snapshot" JSONB NOT NULL,
        "snapshotSize" INTEGER NOT NULL DEFAULT 0,
        "isCompressed" BOOLEAN NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_operation_snapshots_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "UQ_snapshot_canvas_version" UNIQUE ("canvasId", "version")
      )
    `);

    // Operation snapshots indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_os_canvasId" ON "operation_snapshots" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_os_canvas_version"
      ON "operation_snapshots" ("canvasId", "version" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_os_createdAt"
      ON "operation_snapshots" ("createdAt")
    `);

    // GIN index for snapshot JSONB column
    await queryRunner.query(`
      CREATE INDEX "IDX_os_snapshot_gin"
      ON "operation_snapshots" USING GIN ("snapshot" jsonb_path_ops)
    `);

    // ==========================================
    // CREATE UNDO_STACKS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "undo_stacks" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "stackType" "stack_type_enum" NOT NULL,
        "position" INTEGER NOT NULL,
        "operationId" UUID NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_undo_stacks_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_undo_stacks_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_undo_stacks_operation" FOREIGN KEY ("operationId")
          REFERENCES "canvas_operations"("id") ON DELETE CASCADE,
        CONSTRAINT "UQ_undo_stack_position" UNIQUE ("canvasId", "userId", "stackType", "position")
      )
    `);

    // Undo stacks indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_us_canvasId" ON "undo_stacks" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_us_userId" ON "undo_stacks" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_us_stackType" ON "undo_stacks" ("stackType")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_us_canvas_user_type"
      ON "undo_stacks" ("canvasId", "userId", "stackType")
    `);

    // Partial index for expiration cleanup
    await queryRunner.query(`
      CREATE INDEX "IDX_us_expiresAt"
      ON "undo_stacks" ("expiresAt")
      WHERE "expiresAt" IS NOT NULL
    `);

    // ==========================================
    // FUNCTION: Create automatic snapshot
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION create_auto_snapshot()
      RETURNS TRIGGER AS $$
      DECLARE
        v_op_count INTEGER;
        v_snapshot_interval INTEGER := 50;
        v_canvas RECORD;
      BEGIN
        -- Count operations since last snapshot
        SELECT COUNT(*) INTO v_op_count
        FROM canvas_operations co
        WHERE co."canvasId" = NEW."canvasId"
          AND co.version > COALESCE(
            (SELECT MAX(version) FROM operation_snapshots WHERE "canvasId" = NEW."canvasId"),
            0
          );

        -- Create snapshot if threshold reached
        IF v_op_count >= v_snapshot_interval THEN
          SELECT * INTO v_canvas FROM canvases WHERE id = NEW."canvasId";

          INSERT INTO operation_snapshots ("canvasId", version, snapshot, "snapshotSize")
          VALUES (
            NEW."canvasId",
            v_canvas.version,
            jsonb_build_object(
              'nodes', v_canvas.nodes,
              'edges', v_canvas.edges,
              'viewport', v_canvas.viewport,
              'settings', v_canvas.settings
            ),
            pg_column_size(v_canvas.nodes) + pg_column_size(v_canvas.edges)
          )
          ON CONFLICT ("canvasId", version) DO NOTHING;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Create trigger for automatic snapshot
    await queryRunner.query(`
      CREATE TRIGGER trigger_auto_snapshot
      AFTER INSERT ON canvas_operations
      FOR EACH ROW
      WHEN (NEW.status = 'applied')
      EXECUTE FUNCTION create_auto_snapshot()
    `);

    // ==========================================
    // FUNCTION: Get nearest snapshot for version
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_nearest_snapshot(
        p_canvas_id UUID,
        p_target_version INTEGER
      ) RETURNS TABLE(
        snapshot_id UUID,
        snapshot_version INTEGER,
        snapshot_data JSONB,
        operations_to_apply INTEGER
      ) AS $$
      BEGIN
        RETURN QUERY
        WITH nearest AS (
          SELECT
            os.id,
            os.version,
            os.snapshot,
            ABS(os.version - p_target_version) as distance
          FROM operation_snapshots os
          WHERE os."canvasId" = p_canvas_id
            AND os.version <= p_target_version
          ORDER BY os.version DESC
          LIMIT 1
        )
        SELECT
          n.id,
          n.version,
          n.snapshot,
          p_target_version - n.version as ops_to_apply
        FROM nearest n;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Create manual snapshot
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION create_canvas_snapshot(
        p_canvas_id UUID
      ) RETURNS UUID AS $$
      DECLARE
        v_canvas RECORD;
        v_snapshot_id UUID;
      BEGIN
        SELECT * INTO v_canvas FROM canvases WHERE id = p_canvas_id;

        IF v_canvas IS NULL THEN
          RAISE EXCEPTION 'Canvas not found: %', p_canvas_id;
        END IF;

        INSERT INTO operation_snapshots ("canvasId", version, snapshot, "snapshotSize")
        VALUES (
          p_canvas_id,
          v_canvas.version,
          jsonb_build_object(
            'nodes', v_canvas.nodes,
            'edges', v_canvas.edges,
            'viewport', v_canvas.viewport,
            'settings', v_canvas.settings
          ),
          pg_column_size(v_canvas.nodes) + pg_column_size(v_canvas.edges)
        )
        ON CONFLICT ("canvasId", version) DO UPDATE
        SET snapshot = EXCLUDED.snapshot,
            "snapshotSize" = EXCLUDED."snapshotSize",
            "createdAt" = NOW()
        RETURNING id INTO v_snapshot_id;

        RETURN v_snapshot_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Push to undo stack
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION push_undo_stack(
        p_canvas_id UUID,
        p_user_id UUID,
        p_operation_id UUID,
        p_max_size INTEGER DEFAULT 100
      ) RETURNS VOID AS $$
      BEGIN
        -- Shift existing stack items down
        UPDATE undo_stacks
        SET "position" = "position" + 1
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo';

        -- Insert new item at top
        INSERT INTO undo_stacks ("canvasId", "userId", "stackType", "position", "operationId", "expiresAt")
        VALUES (p_canvas_id, p_user_id, 'undo', 0, p_operation_id, NOW() + INTERVAL '24 hours');

        -- Remove items beyond max size
        DELETE FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo'
          AND "position" >= p_max_size;

        -- Clear redo stack on new operation
        DELETE FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'redo';
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Pop from undo stack (move to redo)
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION pop_undo_stack(
        p_canvas_id UUID,
        p_user_id UUID
      ) RETURNS UUID AS $$
      DECLARE
        v_operation_id UUID;
      BEGIN
        -- Get top item
        SELECT "operationId" INTO v_operation_id
        FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo'
          AND "position" = 0;

        IF v_operation_id IS NULL THEN
          RETURN NULL;
        END IF;

        -- Remove from undo
        DELETE FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo'
          AND "position" = 0;

        -- Shift undo stack up
        UPDATE undo_stacks
        SET "position" = "position" - 1
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo';

        -- Shift redo stack down
        UPDATE undo_stacks
        SET "position" = "position" + 1
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'redo';

        -- Push to redo
        INSERT INTO undo_stacks ("canvasId", "userId", "stackType", "position", "operationId", "expiresAt")
        VALUES (p_canvas_id, p_user_id, 'redo', 0, v_operation_id, NOW() + INTERVAL '24 hours');

        RETURN v_operation_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Pop from redo stack (move to undo)
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION pop_redo_stack(
        p_canvas_id UUID,
        p_user_id UUID
      ) RETURNS UUID AS $$
      DECLARE
        v_operation_id UUID;
      BEGIN
        -- Get top item
        SELECT "operationId" INTO v_operation_id
        FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'redo'
          AND "position" = 0;

        IF v_operation_id IS NULL THEN
          RETURN NULL;
        END IF;

        -- Remove from redo
        DELETE FROM undo_stacks
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'redo'
          AND "position" = 0;

        -- Shift redo stack up
        UPDATE undo_stacks
        SET "position" = "position" - 1
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'redo';

        -- Shift undo stack down
        UPDATE undo_stacks
        SET "position" = "position" + 1
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND "stackType" = 'undo';

        -- Push to undo
        INSERT INTO undo_stacks ("canvasId", "userId", "stackType", "position", "operationId", "expiresAt")
        VALUES (p_canvas_id, p_user_id, 'undo', 0, v_operation_id, NOW() + INTERVAL '24 hours');

        RETURN v_operation_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Get undo stack
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_undo_stack(
        p_canvas_id UUID,
        p_user_id UUID,
        p_limit INTEGER DEFAULT 50
      ) RETURNS TABLE(
        operation_id UUID,
        operation_type VARCHAR,
        operation_target_id VARCHAR,
        stack_position INTEGER
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          us."operationId",
          co.type::VARCHAR,
          co."targetId",
          us."position"
        FROM undo_stacks us
        JOIN canvas_operations co ON co.id = us."operationId"
        WHERE us."canvasId" = p_canvas_id
          AND us."userId" = p_user_id
          AND us."stackType" = 'undo'
        ORDER BY us."position" ASC
        LIMIT p_limit;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Get redo stack
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_redo_stack(
        p_canvas_id UUID,
        p_user_id UUID,
        p_limit INTEGER DEFAULT 50
      ) RETURNS TABLE(
        operation_id UUID,
        operation_type VARCHAR,
        operation_target_id VARCHAR,
        stack_position INTEGER
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          us."operationId",
          co.type::VARCHAR,
          co."targetId",
          us."position"
        FROM undo_stacks us
        JOIN canvas_operations co ON co.id = us."operationId"
        WHERE us."canvasId" = p_canvas_id
          AND us."userId" = p_user_id
          AND us."stackType" = 'redo'
        ORDER BY us."position" ASC
        LIMIT p_limit;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Cleanup expired undo stacks
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_expired_undo_stacks()
      RETURNS INTEGER AS $$
      DECLARE
        v_deleted INTEGER;
      BEGIN
        WITH deleted AS (
          DELETE FROM undo_stacks
          WHERE "expiresAt" < NOW()
          RETURNING id
        )
        SELECT COUNT(*) INTO v_deleted FROM deleted;

        RETURN v_deleted;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Compress old snapshots
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION compress_old_snapshots(
        p_canvas_id UUID,
        p_keep_count INTEGER DEFAULT 10
      ) RETURNS INTEGER AS $$
      DECLARE
        v_deleted INTEGER;
      BEGIN
        WITH ranked AS (
          SELECT id, ROW_NUMBER() OVER (ORDER BY version DESC) as rn
          FROM operation_snapshots
          WHERE "canvasId" = p_canvas_id
        ),
        deleted AS (
          DELETE FROM operation_snapshots
          WHERE id IN (SELECT id FROM ranked WHERE rn > p_keep_count)
          RETURNING id
        )
        SELECT COUNT(*) INTO v_deleted FROM deleted;

        RETURN v_deleted;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Clear user undo/redo stacks
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION clear_user_stacks(
        p_canvas_id UUID,
        p_user_id UUID
      ) RETURNS INTEGER AS $$
      DECLARE
        v_deleted INTEGER;
      BEGIN
        WITH deleted AS (
          DELETE FROM undo_stacks
          WHERE "canvasId" = p_canvas_id
            AND "userId" = p_user_id
          RETURNING id
        )
        SELECT COUNT(*) INTO v_deleted FROM deleted;

        RETURN v_deleted;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Get operations for replay
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_operations_for_replay(
        p_canvas_id UUID,
        p_from_version INTEGER,
        p_to_version INTEGER
      ) RETURNS SETOF canvas_operations AS $$
      BEGIN
        RETURN QUERY
        SELECT *
        FROM canvas_operations
        WHERE "canvasId" = p_canvas_id
          AND version > p_from_version
          AND version <= p_to_version
          AND status = 'applied'
        ORDER BY version ASC;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // FUNCTION: Reconstruct canvas at version
    // ==========================================

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION reconstruct_canvas_at_version(
        p_canvas_id UUID,
        p_target_version INTEGER
      ) RETURNS TABLE(
        snapshot_version INTEGER,
        snapshot_data JSONB,
        operations JSONB
      ) AS $$
      DECLARE
        v_snapshot RECORD;
      BEGIN
        -- Get nearest snapshot
        SELECT * INTO v_snapshot
        FROM get_nearest_snapshot(p_canvas_id, p_target_version);

        -- Return snapshot and operations to apply
        RETURN QUERY
        SELECT
          COALESCE(v_snapshot.snapshot_version, 0) as snapshot_version,
          v_snapshot.snapshot_data,
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', co.id,
                'type', co.type,
                'targetId', co."targetId",
                'data', co.data,
                'version', co.version
              )
              ORDER BY co.version
            )
            FROM canvas_operations co
            WHERE co."canvasId" = p_canvas_id
              AND co.version > COALESCE(v_snapshot.snapshot_version, 0)
              AND co.version <= p_target_version
              AND co.status = 'applied'
          ) as operations;
      END;
      $$ LANGUAGE plpgsql
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS reconstruct_canvas_at_version(UUID, INTEGER)`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS get_operations_for_replay(UUID, INTEGER, INTEGER)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS clear_user_stacks(UUID, UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS compress_old_snapshots(UUID, INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_expired_undo_stacks()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_redo_stack(UUID, UUID, INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_undo_stack(UUID, UUID, INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS pop_redo_stack(UUID, UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS pop_undo_stack(UUID, UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS push_undo_stack(UUID, UUID, UUID, INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS create_canvas_snapshot(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_nearest_snapshot(UUID, INTEGER)`);

    // Drop trigger
    await queryRunner.query(`DROP TRIGGER IF EXISTS trigger_auto_snapshot ON canvas_operations`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS create_auto_snapshot()`);

    // Drop tables
    await queryRunner.query(`DROP TABLE IF EXISTS "undo_stacks" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "operation_snapshots" CASCADE`);

    // Drop column from canvas_operations
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_co_inverseData_gin"`);
    await queryRunner.query(`
      ALTER TABLE "canvas_operations"
      DROP COLUMN IF EXISTS "inverseData"
    `);

    // Drop enum
    await queryRunner.query(`DROP TYPE IF EXISTS "stack_type_enum"`);
  }
}
