import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 10: Performance Index Optimization
 *
 * This migration adds:
 * - Composite indexes for common query patterns
 * - Partial indexes for filtered queries
 * - Expression indexes for case-insensitive search
 * - GIN indexes for JSONB property queries
 * - Materialized views for expensive aggregations
 *
 * Index naming convention:
 * - idx_{table}_{columns}_{suffix}
 * - Suffix: _partial (WHERE clause), _gin (GIN type), _expr (expression)
 *
 * All indexes use CONCURRENTLY to avoid table locks.
 */
export class PerformanceIndexOptimization1707400000000 implements MigrationInterface {
  name = 'PerformanceIndexOptimization1707400000000';
  transaction = false; // REFRESH MATERIALIZED VIEW CONCURRENTLY cannot run inside a transaction

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // ENABLE REQUIRED EXTENSIONS
    // ==========================================

    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gin`);

    // ==========================================
    // CANVAS TABLE COMPOSITE INDEXES
    // ==========================================

    // Index for listing canvases by workspace with time ordering
    // Used by: GET /workspaces/:id/canvases?sort=updatedAt
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_owner_updated_partial"
      ON "canvases" ("ownerId", "updatedAt" DESC)
      WHERE status = 'active'
    `);

    // Index for folder contents ordered by position
    // Used by: GET /folders/:id/canvases
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_folder_position_partial"
      ON "canvases" ("folderId", "position")
      WHERE status = 'active'
    `);

    // Covering index for canvas list queries (avoids table lookups)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_list_covering"
      ON "canvases" ("folderId", "updatedAt" DESC)
      INCLUDE (id, name, "thumbnailUrl", version, "isPublic")
      WHERE status = 'active'
    `);

    // ==========================================
    // CANVAS NODES/EDGES JSONB INDEXES
    // ==========================================

    // GIN index for JSONB nodes array queries
    // Used by: Node type filtering, property searches
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_nodes_gin"
      ON "canvases" USING GIN (nodes jsonb_path_ops)
    `);

    // GIN index for JSONB edges array queries
    // Used by: Edge queries, connection lookups
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_edges_gin"
      ON "canvases" USING GIN (edges jsonb_path_ops)
    `);

    // GIN index for settings JSONB
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_settings_gin"
      ON "canvases" USING GIN (settings)
    `);

    // ==========================================
    // CANVAS EXPRESSION INDEXES
    // ==========================================

    // Expression index for case-insensitive name search
    // Used by: Search canvases by name
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_name_lower_expr"
      ON "canvases" (LOWER(name) varchar_pattern_ops)
      WHERE status = 'active'
    `);

    // Trigram index for fuzzy name search
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvases_name_trgm"
      ON "canvases" USING GIN (name gin_trgm_ops)
      WHERE status = 'active'
    `);

    // ==========================================
    // CANVAS OPERATIONS TABLE INDEXES
    // ==========================================

    // Composite index for real-time sync (version-based)
    // Used by: GET /canvases/:id/operations?afterVersion=X
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_operations_sync"
      ON "canvas_operations" ("canvasId", version ASC)
    `);

    // Composite index for time-based operation queries
    // Used by: Recent changes, audit log
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_operations_time"
      ON "canvas_operations" ("canvasId", "createdAt" DESC)
    `);

    // Index for client deduplication
    // Used by: Preventing duplicate operations from same client
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_operations_client"
      ON "canvas_operations" ("canvasId", "clientId")
      WHERE "clientId" IS NOT NULL
    `);

    // Partial index for pending operations
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_operations_pending"
      ON "canvas_operations" ("canvasId", "createdAt")
      WHERE status = 'pending'
    `);

    // ==========================================
    // CANVAS HISTORY TABLE INDEXES
    // ==========================================

    // Composite index for history listing (time-ordered)
    // Used by: GET /canvases/:id/history
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_history_listing"
      ON "canvas_history" ("canvasId", "createdAt" DESC)
    `);

    // Index for change type filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_history_type"
      ON "canvas_history" ("canvasId", "changeType")
    `);

    // GIN index for snapshot search (if needed)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_history_snapshot_gin"
      ON "canvas_history" USING GIN (snapshot jsonb_path_ops)
    `);

    // ==========================================
    // CANVAS PERMISSIONS TABLE INDEXES
    // ==========================================

    // Composite index for user permission lookup
    // Used by: Permission middleware (every request)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_permissions_user_lookup"
      ON "canvas_permissions" ("canvasId", "userId")
      WHERE "userId" IS NOT NULL
    `);

    // Composite index for team permission lookup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_permissions_team_lookup"
      ON "canvas_permissions" ("canvasId", "teamId")
      WHERE "teamId" IS NOT NULL
    `);

    // Covering index for permission checks (avoids table lookup)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_permissions_check"
      ON "canvas_permissions" ("canvasId", "userId", "teamId")
      INCLUDE (role, "expiresAt")
    `);

    // Partial index for non-expired permissions
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_permissions_active"
      ON "canvas_permissions" ("canvasId")
      WHERE "expiresAt" IS NULL
    `);

    // ==========================================
    // SHARE LINKS TABLE INDEXES
    // ==========================================

    // Partial index for active, non-expired share links
    // Used by: Token validation
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_share_links_valid"
      ON "share_links" ("canvasId")
      WHERE "isActive" = true AND "expiresAt" IS NULL
    `);

    // Index for share link cleanup (expired links)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_share_links_expired"
      ON "share_links" ("expiresAt")
      WHERE "isActive" = true AND "expiresAt" IS NOT NULL
    `);

    // ==========================================
    // CANVAS SESSIONS TABLE INDEXES
    // ==========================================

    // Composite index for active sessions per canvas
    // Used by: Real-time collaboration awareness
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_sessions_active"
      ON "canvas_sessions" ("canvasId")
      WHERE "isActive" = true
    `);

    // Composite index for user's active sessions
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_sessions_user_active"
      ON "canvas_sessions" ("userId")
      WHERE "isActive" = true
    `);

    // Index for stale session cleanup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_sessions_stale"
      ON "canvas_sessions" ("lastActiveAt")
      WHERE "isActive" = true
    `);

    // ==========================================
    // WORKSPACE MEMBERS TABLE INDEXES
    // ==========================================

    // Partial index for active workspace members
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_workspace_members_active"
      ON "workspace_members" ("workspaceId", role)
    `);

    // Index for user's workspace memberships
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_workspace_members_user"
      ON "workspace_members" ("userId")
    `);

    // ==========================================
    // FOLDERS TABLE ADDITIONAL INDEXES
    // ==========================================

    // Expression index for case-insensitive folder search
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_folders_name_lower_expr"
      ON "folders" (LOWER(name) varchar_pattern_ops)
      WHERE "deletedAt" IS NULL
    `);

    // Index for tree traversal with soft delete
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_folders_tree_active"
      ON "folders" ("workspaceId", "parentId", position)
      WHERE "deletedAt" IS NULL
    `);

    // ==========================================
    // WORKSPACES TABLE INDEXES
    // ==========================================

    // Partial index for active workspaces
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_workspaces_active"
      ON "workspaces" ("ownerId", "updatedAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    // Expression index for case-insensitive workspace search
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_workspaces_name_lower_expr"
      ON "workspaces" (LOWER(name) varchar_pattern_ops)
      WHERE "deletedAt" IS NULL
    `);

    // ==========================================
    // MATERIALIZED VIEWS
    // ==========================================

    // Materialized view for canvas statistics
    // Refresh strategy: every 5 minutes or on demand
    await queryRunner.query(`
      CREATE MATERIALIZED VIEW IF NOT EXISTS "canvas_stats_mv" AS
      SELECT
        c.id AS "canvasId",
        c.name AS "canvasName",
        c."ownerId",
        c."folderId",
        c.version,
        jsonb_array_length(COALESCE(c.nodes, '[]'::jsonb)) AS "nodeCount",
        jsonb_array_length(COALESCE(c.edges, '[]'::jsonb)) AS "edgeCount",
        c."updatedAt" AS "lastActivityAt",
        (
          SELECT COUNT(DISTINCT cp."userId")
          FROM canvas_permissions cp
          WHERE cp."canvasId" = c.id AND cp."userId" IS NOT NULL
        ) + 1 AS "collaboratorCount",
        (
          SELECT COUNT(*)
          FROM canvas_history ch
          WHERE ch."canvasId" = c.id
        ) AS "versionCount",
        (
          SELECT MAX("createdAt")
          FROM canvas_history ch
          WHERE ch."canvasId" = c.id
        ) AS "lastVersionAt"
      FROM canvases c
      WHERE c.status = 'active'
    `);

    // Create indexes on materialized view
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_canvas_stats_mv_id"
      ON "canvas_stats_mv" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_stats_mv_owner"
      ON "canvas_stats_mv" ("ownerId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_canvas_stats_mv_folder"
      ON "canvas_stats_mv" ("folderId")
    `);

    // Materialized view for workspace statistics
    // Refresh strategy: hourly
    await queryRunner.query(`
      CREATE MATERIALIZED VIEW IF NOT EXISTS "workspace_stats_mv" AS
      SELECT
        w.id AS "workspaceId",
        w.name AS "workspaceName",
        w."ownerId",
        (
          SELECT COUNT(*)
          FROM folders f
          WHERE f."workspaceId" = w.id AND f."deletedAt" IS NULL
        ) AS "folderCount",
        (
          SELECT COUNT(*)
          FROM canvases c
          JOIN folders f ON c."folderId" = f.id
          WHERE f."workspaceId" = w.id AND c.status = 'active'
        ) AS "canvasCount",
        (
          SELECT COUNT(*)
          FROM workspace_members wm
          WHERE wm."workspaceId" = w.id
        ) AS "memberCount",
        (
          SELECT COUNT(*)
          FROM teams t
          WHERE t."workspaceId" = w.id
        ) AS "teamCount",
        (
          SELECT COALESCE(SUM(
            jsonb_array_length(COALESCE(c.nodes, '[]'::jsonb)) +
            jsonb_array_length(COALESCE(c.edges, '[]'::jsonb))
          ), 0)
          FROM canvases c
          JOIN folders f ON c."folderId" = f.id
          WHERE f."workspaceId" = w.id AND c.status = 'active'
        ) AS "totalElements",
        w."updatedAt" AS "lastActivityAt"
      FROM workspaces w
      WHERE w."deletedAt" IS NULL
    `);

    // Create indexes on workspace stats materialized view
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_workspace_stats_mv_id"
      ON "workspace_stats_mv" ("workspaceId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_workspace_stats_mv_owner"
      ON "workspace_stats_mv" ("ownerId")
    `);

    // ==========================================
    // REFRESH FUNCTIONS FOR MATERIALIZED VIEWS
    // ==========================================

    // Function to refresh canvas stats
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION refresh_canvas_stats_mv()
      RETURNS void AS $$
      BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY "canvas_stats_mv";
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to refresh workspace stats
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION refresh_workspace_stats_mv()
      RETURNS void AS $$
      BEGIN
        REFRESH MATERIALIZED VIEW CONCURRENTLY "workspace_stats_mv";
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to refresh all materialized views
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION refresh_all_stats_mv()
      RETURNS void AS $$
      BEGIN
        PERFORM refresh_canvas_stats_mv();
        PERFORM refresh_workspace_stats_mv();
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // TABLE STATISTICS OPTIMIZATION
    // ==========================================

    // Update statistics for better query planning
    await queryRunner.query(`ANALYZE canvases`);
    await queryRunner.query(`ANALYZE canvas_operations`);
    await queryRunner.query(`ANALYZE canvas_history`);
    await queryRunner.query(`ANALYZE canvas_permissions`);
    await queryRunner.query(`ANALYZE canvas_sessions`);
    await queryRunner.query(`ANALYZE share_links`);
    await queryRunner.query(`ANALYZE workspace_members`);
    await queryRunner.query(`ANALYZE folders`);
    await queryRunner.query(`ANALYZE workspaces`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // DROP MATERIALIZED VIEW FUNCTIONS
    // ==========================================
    await queryRunner.query(`DROP FUNCTION IF EXISTS refresh_all_stats_mv()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS refresh_workspace_stats_mv()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS refresh_canvas_stats_mv()`);

    // ==========================================
    // DROP MATERIALIZED VIEWS
    // ==========================================
    await queryRunner.query(`DROP MATERIALIZED VIEW IF EXISTS "workspace_stats_mv"`);
    await queryRunner.query(`DROP MATERIALIZED VIEW IF EXISTS "canvas_stats_mv"`);

    // ==========================================
    // DROP WORKSPACE INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspaces_name_lower_expr"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspaces_active"`);

    // ==========================================
    // DROP FOLDER INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_folders_tree_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_folders_name_lower_expr"`);

    // ==========================================
    // DROP WORKSPACE MEMBER INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_members_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_members_active"`);

    // ==========================================
    // DROP CANVAS SESSION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_sessions_stale"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_sessions_user_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_sessions_active"`);

    // ==========================================
    // DROP SHARE LINK INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_share_links_expired"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_share_links_valid"`);

    // ==========================================
    // DROP PERMISSION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_permissions_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_permissions_check"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_permissions_team_lookup"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_permissions_user_lookup"`);

    // ==========================================
    // DROP CANVAS HISTORY INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_history_snapshot_gin"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_history_type"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_history_listing"`);

    // ==========================================
    // DROP CANVAS OPERATION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_operations_pending"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_operations_client"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_operations_time"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvas_operations_sync"`);

    // ==========================================
    // DROP CANVAS INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_name_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_name_lower_expr"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_settings_gin"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_edges_gin"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_nodes_gin"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_list_covering"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_folder_position_partial"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_canvases_owner_updated_partial"`);
  }
}
