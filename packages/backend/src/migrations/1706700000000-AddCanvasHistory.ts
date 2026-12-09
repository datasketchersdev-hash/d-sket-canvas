import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Canvas History migration for D-Sket Canvas
 *
 * Creates the canvas_history table for version tracking and restore functionality.
 *
 * Features:
 * - Complete snapshot storage using JSONB for efficient storage and querying
 * - Unique constraint on (canvasId, version) for data integrity
 * - Optimized indexes for common query patterns:
 *   - Version lookup by canvas
 *   - Time-based history queries
 *   - User audit trail queries
 * - Database functions for:
 *   - Retrieving canvas at specific version
 *   - Automatic history cleanup (retention policy)
 *   - History statistics
 * - Optional trigger for automatic history recording on canvas updates
 *
 * Storage considerations:
 * - JSONB snapshot enables compression and efficient storage
 * - GIN index allows searching within snapshots if needed
 * - Partial index on active canvases improves query performance
 */
export class AddCanvasHistory1706700000000 implements MigrationInterface {
  name = 'AddCanvasHistory1706700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE CANVAS_CHANGE_TYPE ENUM
    // ==========================================
    await queryRunner.query(`
      CREATE TYPE "canvas_change_type_enum" AS ENUM ('create', 'update', 'restore', 'auto_save')
    `);

    // ==========================================
    // CREATE CANVAS_HISTORY TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "canvas_history" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "version" INTEGER NOT NULL,
        "snapshot" JSONB NOT NULL,
        "changeType" "canvas_change_type_enum" DEFAULT 'update' NOT NULL,
        "changedBy" UUID,
        "changeMetadata" JSONB,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_canvas_history_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_history_user" FOREIGN KEY ("changedBy")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "UQ_canvas_history_canvas_version" UNIQUE ("canvasId", "version")
      )
    `);

    // Add comment to the table for documentation
    await queryRunner.query(`
      COMMENT ON TABLE "canvas_history" IS 'Stores complete snapshots of canvas state for version history and restore functionality'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "canvas_history"."snapshot" IS 'Complete canvas state snapshot for restoration'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "canvas_history"."changeMetadata" IS 'Optional metadata about the specific changes made'
    `);

    // ==========================================
    // CANVAS_HISTORY INDEXES
    // ==========================================

    // Composite index for fetching version history of a canvas (most common query)
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_canvas_version"
      ON "canvas_history" ("canvasId", "version" DESC)
    `);

    // Composite index for time-based queries within a canvas
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_canvas_created"
      ON "canvas_history" ("canvasId", "createdAt" DESC)
    `);

    // Index for user audit trail queries
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_changedBy"
      ON "canvas_history" ("changedBy")
      WHERE "changedBy" IS NOT NULL
    `);

    // Index for filtering by change type
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_changeType"
      ON "canvas_history" ("changeType")
    `);

    // Index for cleanup queries (finding old history entries)
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_createdAt"
      ON "canvas_history" ("createdAt")
    `);

    // GIN index for searching within snapshots (optional, for advanced queries)
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_history_snapshot_gin"
      ON "canvas_history" USING GIN ("snapshot" jsonb_path_ops)
    `);

    // ==========================================
    // ADD PARTIAL INDEX FOR ACTIVE CANVASES
    // ==========================================

    // Partial index on canvases for active status (common filter)
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_active"
      ON "canvases" ("ownerId", "updatedAt" DESC)
      WHERE "status" = 'active'
    `);

    // Partial index for public active canvases (public gallery queries)
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_public_active"
      ON "canvases" ("updatedAt" DESC)
      WHERE "status" = 'active' AND "isPublic" = true
    `);

    // ==========================================
    // DATABASE FUNCTIONS
    // ==========================================

    // Function: Get canvas state at specific version
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_canvas_at_version(
        p_canvas_id UUID,
        p_version INTEGER
      )
      RETURNS JSONB AS $$
      DECLARE
        result JSONB;
      BEGIN
        SELECT "snapshot"
        INTO result
        FROM "canvas_history"
        WHERE "canvasId" = p_canvas_id AND "version" = p_version;

        IF result IS NULL THEN
          RAISE EXCEPTION 'Canvas version % not found for canvas %', p_version, p_canvas_id;
        END IF;

        RETURN result;
      END;
      $$ LANGUAGE plpgsql STABLE
    `);

    // Function: Get latest N versions of a canvas
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_canvas_version_history(
        p_canvas_id UUID,
        p_limit INTEGER DEFAULT 50,
        p_offset INTEGER DEFAULT 0
      )
      RETURNS TABLE (
        version INTEGER,
        change_type TEXT,
        changed_by UUID,
        change_metadata JSONB,
        created_at TIMESTAMP WITH TIME ZONE
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          ch."version",
          ch."changeType"::TEXT,
          ch."changedBy",
          ch."changeMetadata",
          ch."createdAt"
        FROM "canvas_history" ch
        WHERE ch."canvasId" = p_canvas_id
        ORDER BY ch."version" DESC
        LIMIT p_limit
        OFFSET p_offset;
      END;
      $$ LANGUAGE plpgsql STABLE
    `);

    // Function: Cleanup old canvas history (keep last N versions per canvas)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_canvas_history(
        p_max_versions_per_canvas INTEGER DEFAULT 100
      )
      RETURNS INTEGER AS $$
      DECLARE
        deleted_count INTEGER;
      BEGIN
        WITH versions_to_keep AS (
          SELECT
            ch.id,
            ROW_NUMBER() OVER (
              PARTITION BY ch."canvasId"
              ORDER BY ch."version" DESC
            ) as rn
          FROM "canvas_history" ch
        ),
        versions_to_delete AS (
          SELECT id
          FROM versions_to_keep
          WHERE rn > p_max_versions_per_canvas
        )
        DELETE FROM "canvas_history"
        WHERE id IN (SELECT id FROM versions_to_delete);

        GET DIAGNOSTICS deleted_count = ROW_COUNT;
        RETURN deleted_count;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Cleanup history older than a specified interval
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_canvas_history_by_age(
        p_retention_interval INTERVAL DEFAULT INTERVAL '90 days',
        p_min_versions_to_keep INTEGER DEFAULT 10
      )
      RETURNS INTEGER AS $$
      DECLARE
        deleted_count INTEGER;
      BEGIN
        WITH recent_versions AS (
          -- Keep at least p_min_versions_to_keep per canvas regardless of age
          SELECT
            ch.id,
            ROW_NUMBER() OVER (
              PARTITION BY ch."canvasId"
              ORDER BY ch."version" DESC
            ) as rn
          FROM "canvas_history" ch
        ),
        protected_ids AS (
          SELECT id FROM recent_versions WHERE rn <= p_min_versions_to_keep
        )
        DELETE FROM "canvas_history"
        WHERE "createdAt" < NOW() - p_retention_interval
          AND id NOT IN (SELECT id FROM protected_ids);

        GET DIAGNOSTICS deleted_count = ROW_COUNT;
        RETURN deleted_count;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Get history statistics for a canvas
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_canvas_history_stats(
        p_canvas_id UUID
      )
      RETURNS TABLE (
        total_versions BIGINT,
        oldest_version INTEGER,
        latest_version INTEGER,
        oldest_timestamp TIMESTAMP WITH TIME ZONE,
        latest_timestamp TIMESTAMP WITH TIME ZONE,
        total_storage_bytes BIGINT,
        change_type_counts JSONB
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          COUNT(*)::BIGINT as total_versions,
          MIN(ch."version") as oldest_version,
          MAX(ch."version") as latest_version,
          MIN(ch."createdAt") as oldest_timestamp,
          MAX(ch."createdAt") as latest_timestamp,
          COALESCE(SUM(pg_column_size(ch."snapshot"))::BIGINT, 0) as total_storage_bytes,
          jsonb_object_agg(
            COALESCE(ch."changeType"::TEXT, 'unknown'),
            COALESCE(counts.cnt, 0)
          ) as change_type_counts
        FROM "canvas_history" ch
        LEFT JOIN (
          SELECT "changeType", COUNT(*) as cnt
          FROM "canvas_history"
          WHERE "canvasId" = p_canvas_id
          GROUP BY "changeType"
        ) counts ON ch."changeType" = counts."changeType"
        WHERE ch."canvasId" = p_canvas_id
        GROUP BY counts.cnt, counts."changeType", ch."changeType";
      END;
      $$ LANGUAGE plpgsql STABLE
    `);

    // Function: Record canvas history entry (used by application or trigger)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION record_canvas_history(
        p_canvas_id UUID,
        p_change_type TEXT DEFAULT 'update',
        p_changed_by UUID DEFAULT NULL,
        p_change_metadata JSONB DEFAULT NULL
      )
      RETURNS UUID AS $$
      DECLARE
        v_history_id UUID;
        v_canvas RECORD;
        v_next_version INTEGER;
      BEGIN
        -- Get current canvas data
        SELECT id, name, description, nodes, edges, viewport, settings, version
        INTO v_canvas
        FROM canvases
        WHERE id = p_canvas_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Canvas % not found', p_canvas_id;
        END IF;

        -- Calculate next version number
        SELECT COALESCE(MAX(version), 0) + 1
        INTO v_next_version
        FROM canvas_history
        WHERE "canvasId" = p_canvas_id;

        -- Insert history entry
        INSERT INTO canvas_history (
          "canvasId",
          "version",
          "snapshot",
          "changeType",
          "changedBy",
          "changeMetadata"
        ) VALUES (
          p_canvas_id,
          v_next_version,
          jsonb_build_object(
            'name', v_canvas.name,
            'description', v_canvas.description,
            'nodes', v_canvas.nodes,
            'edges', v_canvas.edges,
            'viewport', v_canvas.viewport,
            'settings', v_canvas.settings
          ),
          p_change_type::canvas_change_type_enum,
          p_changed_by,
          p_change_metadata
        )
        RETURNING id INTO v_history_id;

        -- Update canvas version number
        UPDATE canvases
        SET version = v_next_version
        WHERE id = p_canvas_id;

        RETURN v_history_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Restore canvas to specific version
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION restore_canvas_to_version(
        p_canvas_id UUID,
        p_version INTEGER,
        p_restored_by UUID DEFAULT NULL
      )
      RETURNS UUID AS $$
      DECLARE
        v_history_id UUID;
        v_snapshot JSONB;
        v_next_version INTEGER;
      BEGIN
        -- Get the snapshot for the requested version
        SELECT snapshot
        INTO v_snapshot
        FROM canvas_history
        WHERE "canvasId" = p_canvas_id AND version = p_version;

        IF v_snapshot IS NULL THEN
          RAISE EXCEPTION 'Canvas version % not found for canvas %', p_version, p_canvas_id;
        END IF;

        -- Update canvas with restored data
        UPDATE canvases
        SET
          name = v_snapshot->>'name',
          description = v_snapshot->>'description',
          nodes = (v_snapshot->'nodes')::JSONB,
          edges = (v_snapshot->'edges')::JSONB,
          viewport = (v_snapshot->'viewport')::JSONB,
          settings = (v_snapshot->'settings')::JSONB,
          "updatedAt" = NOW()
        WHERE id = p_canvas_id;

        -- Record the restore as a new history entry
        SELECT record_canvas_history(
          p_canvas_id,
          'restore',
          p_restored_by,
          jsonb_build_object('restoredFromVersion', p_version)
        ) INTO v_history_id;

        RETURN v_history_id;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // OPTIONAL: AUTO-RECORD TRIGGER
    // ==========================================
    // This trigger can be enabled to automatically record history on canvas updates
    // It's commented out by default to allow application-level control
    // Uncomment if you want database-level automatic history recording
    //
    // To enable, uncomment the following code block:
    //
    // await queryRunner.query(`
    //   CREATE OR REPLACE FUNCTION auto_record_canvas_history()
    //   RETURNS TRIGGER AS $$
    //   BEGIN
    //     IF (OLD.nodes = NEW.nodes AND
    //         OLD.edges = NEW.edges AND
    //         OLD.viewport = NEW.viewport AND
    //         OLD.settings = NEW.settings AND
    //         OLD.name = NEW.name AND
    //         OLD.description IS NOT DISTINCT FROM NEW.description) THEN
    //       RETURN NEW;
    //     END IF;
    //     PERFORM record_canvas_history(NEW.id, 'update', NULL, NULL);
    //     RETURN NEW;
    //   END;
    //   $$ LANGUAGE plpgsql
    // `);
    //
    // await queryRunner.query(`
    //   CREATE TRIGGER canvas_auto_history
    //   AFTER UPDATE ON canvases
    //   FOR EACH ROW
    //   EXECUTE FUNCTION auto_record_canvas_history()
    // `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop trigger if it exists
    await queryRunner.query(`DROP TRIGGER IF EXISTS canvas_auto_history ON canvases`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS auto_record_canvas_history()`);

    // Drop helper functions in reverse dependency order
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS restore_canvas_to_version(UUID, INTEGER, UUID)`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS record_canvas_history(UUID, TEXT, UUID, JSONB)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_canvas_history_stats(UUID)`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS cleanup_canvas_history_by_age(INTERVAL, INTEGER)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_canvas_history(INTEGER)`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS get_canvas_version_history(UUID, INTEGER, INTEGER)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_canvas_at_version(UUID, INTEGER)`);

    // Drop partial indexes on canvases
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_canvases_public_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_canvases_active"`);

    // Drop table (indexes are automatically dropped with table)
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_history" CASCADE`);

    // Drop enum
    await queryRunner.query(`DROP TYPE IF EXISTS "canvas_change_type_enum"`);
  }
}
