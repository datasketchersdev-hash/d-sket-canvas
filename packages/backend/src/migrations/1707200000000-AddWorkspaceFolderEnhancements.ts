import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 8: Workspace & Folder Enhancements
 *
 * This migration adds:
 * - New columns to folders table (depth, position, icon, is_expanded, created_by, deleted_at)
 * - Position column to canvases table for ordering within folders
 * - Database functions for tree operations (get_folder_descendants, get_folder_ancestors, move_folder, get_folder_tree)
 * - Triggers for path management and circular reference prevention
 * - Constraints for data integrity
 * - Optimized indexes for tree queries
 *
 * Uses Materialized Path pattern for efficient tree operations.
 */
export class AddWorkspaceFolderEnhancements1707200000000 implements MigrationInterface {
  name = 'AddWorkspaceFolderEnhancements1707200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // ADD NEW COLUMNS TO FOLDERS TABLE
    // ==========================================

    // Add depth column (calculated from path, cached for query efficiency)
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "depth" INTEGER DEFAULT 0 NOT NULL
    `);

    // Add position column for ordering within parent
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "position" INTEGER DEFAULT 0 NOT NULL
    `);

    // Add icon column (emoji or icon identifier)
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "icon" VARCHAR(50)
    `);

    // Add isExpanded column for UI state
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "isExpanded" BOOLEAN DEFAULT true NOT NULL
    `);

    // Add createdBy column for tracking folder creator
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "createdBy" UUID
    `);

    // Add foreign key for createdBy
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD CONSTRAINT "FK_folders_created_by"
      FOREIGN KEY ("createdBy") REFERENCES "users"("id")
      ON DELETE SET NULL
    `);

    // Add deletedAt column for soft delete
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP WITH TIME ZONE
    `);

    // ==========================================
    // ADD NEW COLUMNS TO CANVASES TABLE
    // ==========================================

    // Add position column for ordering within folder
    await queryRunner.query(`
      ALTER TABLE "canvases"
      ADD COLUMN IF NOT EXISTS "position" INTEGER DEFAULT 0 NOT NULL
    `);

    // ==========================================
    // CREATE NEW INDEXES
    // ==========================================

    // Folders indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_workspace_parent_position"
      ON "folders" ("workspaceId", "parentId", "position")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_workspace_path"
      ON "folders" ("workspaceId", "path")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_depth"
      ON "folders" ("depth")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_deleted_at"
      ON "folders" ("deletedAt")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_created_by"
      ON "folders" ("createdBy")
    `);

    // Enable pg_trgm extension for path prefix queries (if not exists)
    await queryRunner.query(`
      CREATE EXTENSION IF NOT EXISTS pg_trgm
    `);

    // GIN index for path prefix queries using trigram
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_folders_path_gin"
      ON "folders" USING GIN ("path" gin_trgm_ops)
    `);

    // Canvases indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvases_folder_position"
      ON "canvases" ("folderId", "position")
    `);

    // ==========================================
    // ADD CONSTRAINTS
    // ==========================================

    // Depth constraint (max 20 levels of nesting)
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD CONSTRAINT "CHK_folders_max_depth"
      CHECK ("depth" <= 20)
    `);

    // Path length constraint
    await queryRunner.query(`
      ALTER TABLE "folders"
      ADD CONSTRAINT "CHK_folders_path_length"
      CHECK (LENGTH("path") <= 2000)
    `);

    // Unique constraint on (workspace_id, parent_id, name) for non-deleted folders
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_folders_unique_name_in_parent"
      ON "folders" ("workspaceId", COALESCE("parentId", '00000000-0000-0000-0000-000000000000'::UUID), "name")
      WHERE "deletedAt" IS NULL
    `);

    // ==========================================
    // CREATE HELPER FUNCTIONS
    // ==========================================

    // Function: Calculate depth from path
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION calculate_folder_depth(p_path VARCHAR)
      RETURNS INTEGER AS $$
      BEGIN
        -- Count the number of path segments (UUIDs between slashes)
        -- Root path "/" has depth 0
        IF p_path = '/' THEN
          RETURN 0;
        END IF;
        -- Count segments by counting occurrences of non-empty segments
        RETURN (LENGTH(p_path) - LENGTH(REPLACE(p_path, '/', ''))) - 1;
      END;
      $$ LANGUAGE plpgsql IMMUTABLE
    `);

    // Function: Get all descendants of a folder
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_folder_descendants(p_folder_id UUID)
      RETURNS TABLE(
        id UUID,
        name VARCHAR,
        path VARCHAR,
        depth INTEGER
      ) AS $$
      DECLARE
        v_folder_path VARCHAR;
      BEGIN
        -- Get the full path of the target folder
        SELECT f.path || f.id || '/' INTO v_folder_path
        FROM folders f
        WHERE f.id = p_folder_id;

        IF v_folder_path IS NULL THEN
          RETURN;
        END IF;

        -- Return all folders whose path starts with the target folder's full path
        RETURN QUERY
        SELECT f.id, f.name, f.path, f.depth
        FROM folders f
        WHERE f.path LIKE v_folder_path || '%'
          AND f."deletedAt" IS NULL
        ORDER BY f.path, f.position;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Get all ancestors of a folder (breadcrumb)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_folder_ancestors(p_folder_id UUID)
      RETURNS TABLE(
        id UUID,
        name VARCHAR,
        depth INTEGER
      ) AS $$
      DECLARE
        v_path VARCHAR;
        v_ancestor_ids UUID[];
      BEGIN
        -- Get the path of the target folder
        SELECT f.path INTO v_path
        FROM folders f
        WHERE f.id = p_folder_id;

        IF v_path IS NULL OR v_path = '/' THEN
          RETURN;
        END IF;

        -- Extract ancestor IDs from path
        v_ancestor_ids := string_to_array(
          TRIM(BOTH '/' FROM v_path),
          '/'
        )::UUID[];

        -- Return ancestors in order from root to parent
        RETURN QUERY
        SELECT f.id, f.name, f.depth
        FROM folders f
        WHERE f.id = ANY(v_ancestor_ids)
          AND f."deletedAt" IS NULL
        ORDER BY f.depth;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Move folder to new parent (updates path for all descendants)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION move_folder(
        p_folder_id UUID,
        p_new_parent_id UUID
      ) RETURNS VOID AS $$
      DECLARE
        v_old_path VARCHAR;
        v_old_full_path VARCHAR;
        v_new_path VARCHAR;
        v_new_full_path VARCHAR;
        v_new_depth INTEGER;
        v_workspace_id UUID;
      BEGIN
        -- Get current folder info
        SELECT f.path, f.path || f.id || '/', f."workspaceId"
        INTO v_old_path, v_old_full_path, v_workspace_id
        FROM folders f
        WHERE f.id = p_folder_id;

        IF v_old_path IS NULL THEN
          RAISE EXCEPTION 'Folder not found: %', p_folder_id;
        END IF;

        -- Determine new path based on new parent
        IF p_new_parent_id IS NULL THEN
          v_new_path := '/';
          v_new_depth := 0;
        ELSE
          -- Check for circular reference
          SELECT f.path || f.id || '/', f.depth + 1
          INTO v_new_path, v_new_depth
          FROM folders f
          WHERE f.id = p_new_parent_id;

          IF v_new_path IS NULL THEN
            RAISE EXCEPTION 'Parent folder not found: %', p_new_parent_id;
          END IF;

          -- Check if new parent is a descendant of the folder being moved
          IF v_new_path LIKE v_old_full_path || '%' THEN
            RAISE EXCEPTION 'Cannot move folder into its own descendant';
          END IF;
        END IF;

        -- Check max depth constraint
        IF v_new_depth > 20 THEN
          RAISE EXCEPTION 'Maximum folder depth (20) exceeded';
        END IF;

        v_new_full_path := v_new_path || p_folder_id || '/';

        -- Update the folder itself
        UPDATE folders
        SET
          "parentId" = p_new_parent_id,
          path = v_new_path,
          depth = v_new_depth,
          "updatedAt" = NOW()
        WHERE id = p_folder_id;

        -- Update all descendants' paths
        UPDATE folders
        SET
          path = v_new_full_path || SUBSTRING(path FROM LENGTH(v_old_full_path) + 1),
          depth = v_new_depth + 1 + (depth - calculate_folder_depth(v_old_full_path)),
          "updatedAt" = NOW()
        WHERE path LIKE v_old_full_path || '%';
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function: Get folder tree for a workspace (limited depth)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_folder_tree(
        p_workspace_id UUID,
        p_max_depth INTEGER DEFAULT 10
      )
      RETURNS TABLE(
        id UUID,
        name VARCHAR,
        parent_id UUID,
        path VARCHAR,
        depth INTEGER,
        "position" INTEGER,
        icon VARCHAR,
        color VARCHAR,
        is_expanded BOOLEAN,
        canvas_count BIGINT
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          f.id,
          f.name,
          f."parentId" AS parent_id,
          f.path,
          f.depth,
          f.position,
          f.icon,
          f.color,
          f."isExpanded" AS is_expanded,
          (
            SELECT COUNT(*)::BIGINT
            FROM canvases c
            WHERE c."folderId" = f.id
              AND c.status != 'deleted'
          ) AS canvas_count
        FROM folders f
        WHERE f."workspaceId" = p_workspace_id
          AND f."deletedAt" IS NULL
          AND f.depth <= p_max_depth
        ORDER BY f.path, f.position;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // CREATE TRIGGERS
    // ==========================================

    // Trigger function: Calculate depth from path
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_calculate_folder_depth()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.depth := calculate_folder_depth(NEW.path);
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "calculate_folder_depth" ON "folders"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "calculate_folder_depth"
      BEFORE INSERT OR UPDATE OF "path" ON "folders"
      FOR EACH ROW
      EXECUTE FUNCTION trigger_calculate_folder_depth()
    `);

    // Trigger function: Update path when parent changes
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_update_folder_path_on_parent_change()
      RETURNS TRIGGER AS $$
      DECLARE
        v_new_path VARCHAR;
        v_parent_path VARCHAR;
      BEGIN
        IF OLD."parentId" IS NOT DISTINCT FROM NEW."parentId" THEN
          RETURN NEW;
        END IF;

        -- Calculate new path
        IF NEW."parentId" IS NULL THEN
          v_new_path := '/';
        ELSE
          SELECT f.path || f.id || '/' INTO v_parent_path
          FROM folders f
          WHERE f.id = NEW."parentId";

          IF v_parent_path IS NULL THEN
            RAISE EXCEPTION 'Parent folder not found: %', NEW."parentId";
          END IF;

          v_new_path := v_parent_path;
        END IF;

        NEW.path := v_new_path;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "update_folder_path_on_parent_change" ON "folders"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "update_folder_path_on_parent_change"
      BEFORE UPDATE OF "parentId" ON "folders"
      FOR EACH ROW
      WHEN (OLD."parentId" IS DISTINCT FROM NEW."parentId")
      EXECUTE FUNCTION trigger_update_folder_path_on_parent_change()
    `);

    // Trigger function: Update descendant paths when path changes
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_update_descendant_paths()
      RETURNS TRIGGER AS $$
      DECLARE
        v_old_full_path VARCHAR;
        v_new_full_path VARCHAR;
      BEGIN
        IF OLD.path IS NOT DISTINCT FROM NEW.path THEN
          RETURN NEW;
        END IF;

        v_old_full_path := OLD.path || OLD.id || '/';
        v_new_full_path := NEW.path || NEW.id || '/';

        -- Update all descendants' paths
        UPDATE folders
        SET path = v_new_full_path || SUBSTRING(path FROM LENGTH(v_old_full_path) + 1)
        WHERE path LIKE v_old_full_path || '%';

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "update_descendant_paths" ON "folders"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "update_descendant_paths"
      AFTER UPDATE OF "path" ON "folders"
      FOR EACH ROW
      WHEN (OLD.path IS DISTINCT FROM NEW.path)
      EXECUTE FUNCTION trigger_update_descendant_paths()
    `);

    // Trigger function: Prevent circular references
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_prevent_circular_folder_reference()
      RETURNS TRIGGER AS $$
      DECLARE
        v_parent_path VARCHAR;
        v_current_full_path VARCHAR;
      BEGIN
        IF NEW."parentId" IS NULL THEN
          RETURN NEW;
        END IF;

        -- Get current folder's full path (for existing folders)
        IF TG_OP = 'UPDATE' THEN
          v_current_full_path := OLD.path || OLD.id || '/';

          -- Get potential parent's path
          SELECT f.path INTO v_parent_path
          FROM folders f
          WHERE f.id = NEW."parentId";

          -- Check if the new parent is a descendant of the current folder
          IF v_parent_path LIKE v_current_full_path || '%' THEN
            RAISE EXCEPTION 'Circular reference detected: cannot move folder into its own descendant';
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "prevent_circular_folder_reference" ON "folders"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "prevent_circular_folder_reference"
      BEFORE UPDATE OF "parentId" ON "folders"
      FOR EACH ROW
      WHEN (OLD."parentId" IS DISTINCT FROM NEW."parentId")
      EXECUTE FUNCTION trigger_prevent_circular_folder_reference()
    `);

    // Trigger function: Cascade soft delete to descendants
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_cascade_folder_soft_delete()
      RETURNS TRIGGER AS $$
      DECLARE
        v_full_path VARCHAR;
      BEGIN
        IF NEW."deletedAt" IS NOT NULL AND OLD."deletedAt" IS NULL THEN
          v_full_path := OLD.path || OLD.id || '/';

          -- Soft delete all descendant folders
          UPDATE folders
          SET "deletedAt" = NEW."deletedAt"
          WHERE path LIKE v_full_path || '%'
            AND "deletedAt" IS NULL;

          -- Soft delete all canvases in this folder and descendants
          UPDATE canvases
          SET status = 'deleted'
          WHERE "folderId" IN (
            SELECT id FROM folders
            WHERE path LIKE v_full_path || '%'
               OR id = OLD.id
          )
          AND status != 'deleted';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "cascade_folder_soft_delete" ON "folders"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "cascade_folder_soft_delete"
      AFTER UPDATE OF "deletedAt" ON "folders"
      FOR EACH ROW
      WHEN (NEW."deletedAt" IS NOT NULL AND OLD."deletedAt" IS NULL)
      EXECUTE FUNCTION trigger_cascade_folder_soft_delete()
    `);

    // ==========================================
    // UPDATE EXISTING DATA
    // ==========================================

    // Calculate and set depth for existing folders
    await queryRunner.query(`
      UPDATE folders
      SET depth = calculate_folder_depth(path)
      WHERE depth = 0 AND path != '/'
    `);

    // Migrate sortOrder to position for existing folders
    await queryRunner.query(`
      UPDATE folders
      SET position = "sortOrder"
      WHERE position = 0 AND "sortOrder" != 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // DROP TRIGGERS
    // ==========================================
    await queryRunner.query(`DROP TRIGGER IF EXISTS "cascade_folder_soft_delete" ON "folders"`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "prevent_circular_folder_reference" ON "folders"`,
    );
    await queryRunner.query(`DROP TRIGGER IF EXISTS "update_descendant_paths" ON "folders"`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "update_folder_path_on_parent_change" ON "folders"`,
    );
    await queryRunner.query(`DROP TRIGGER IF EXISTS "calculate_folder_depth" ON "folders"`);

    // ==========================================
    // DROP FUNCTIONS
    // ==========================================
    await queryRunner.query(`DROP FUNCTION IF EXISTS trigger_cascade_folder_soft_delete()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS trigger_prevent_circular_folder_reference()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS trigger_update_descendant_paths()`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS trigger_update_folder_path_on_parent_change()`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS trigger_calculate_folder_depth()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_folder_tree(UUID, INTEGER)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS move_folder(UUID, UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_folder_ancestors(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_folder_descendants(UUID)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS calculate_folder_depth(VARCHAR)`);

    // ==========================================
    // DROP CONSTRAINTS
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_unique_name_in_parent"`);
    await queryRunner.query(
      `ALTER TABLE "folders" DROP CONSTRAINT IF EXISTS "CHK_folders_path_length"`,
    );
    await queryRunner.query(
      `ALTER TABLE "folders" DROP CONSTRAINT IF EXISTS "CHK_folders_max_depth"`,
    );

    // ==========================================
    // DROP INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_canvases_folder_position"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_path_gin"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_created_by"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_deleted_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_depth"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_workspace_path"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_folders_workspace_parent_position"`);

    // ==========================================
    // DROP COLUMNS FROM CANVASES
    // ==========================================
    await queryRunner.query(`ALTER TABLE "canvases" DROP COLUMN IF EXISTS "position"`);

    // ==========================================
    // DROP COLUMNS FROM FOLDERS
    // ==========================================
    await queryRunner.query(
      `ALTER TABLE "folders" DROP CONSTRAINT IF EXISTS "FK_folders_created_by"`,
    );
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "deletedAt"`);
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "createdBy"`);
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "isExpanded"`);
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "icon"`);
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "position"`);
    await queryRunner.query(`ALTER TABLE "folders" DROP COLUMN IF EXISTS "depth"`);
  }
}
