import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 9: Export/Import and Template Functionality
 *
 * This migration adds:
 * - export_settings table for user export preferences
 * - canvas_templates table for reusable canvas structures
 * - import_history table for tracking import operations
 * - ENUM types for formats, source types, and statuses
 * - Proper indexes for common query patterns
 * - Foreign key constraints for data integrity
 *
 * Features:
 * - Export settings: per-canvas, per-user, format-specific configurations
 * - Templates: public/workspace-scoped, categorized, tagged, with usage tracking
 * - Import history: full audit trail, status tracking, error logging
 */
export class AddExportImportSchema1707300000000 implements MigrationInterface {
  name = 'AddExportImportSchema1707300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUM TYPES
    // ==========================================

    // Export format enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "export_format_enum" AS ENUM ('json', 'png', 'svg', 'pdf');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Import source type enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "import_source_type_enum" AS ENUM ('file', 'template', 'url');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Import source format enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "import_source_format_enum" AS ENUM ('json', 'jsoncanvas', 'excalidraw', 'drawio');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Import status enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "import_status_enum" AS ENUM ('pending', 'processing', 'completed', 'failed');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // ==========================================
    // CREATE EXPORT_SETTINGS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "export_settings" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "canvasId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "format" "export_format_enum" NOT NULL,
        "settings" JSONB NOT NULL DEFAULT '{}',
        "isDefault" BOOLEAN NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "FK_export_settings_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_export_settings_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Export settings indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_export_settings_canvas_user"
      ON "export_settings" ("canvasId", "userId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_export_settings_user_format"
      ON "export_settings" ("userId", "format")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_export_settings_canvas_format_default"
      ON "export_settings" ("canvasId", "format", "isDefault")
    `);

    // Unique constraint: only one default setting per canvas, user, format combination
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_export_settings_unique_default"
      ON "export_settings" ("canvasId", "userId", "format")
      WHERE "isDefault" = true
    `);

    // ==========================================
    // CREATE CANVAS_TEMPLATES TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "canvas_templates" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" VARCHAR(255) NOT NULL,
        "description" TEXT,
        "category" VARCHAR(100) NOT NULL,
        "thumbnailUrl" VARCHAR(500),
        "canvasData" JSONB NOT NULL,
        "isPublic" BOOLEAN NOT NULL DEFAULT false,
        "isOfficial" BOOLEAN NOT NULL DEFAULT false,
        "usageCount" INTEGER NOT NULL DEFAULT 0,
        "createdBy" UUID NOT NULL,
        "workspaceId" UUID,
        "tags" VARCHAR[] DEFAULT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_canvas_templates_creator" FOREIGN KEY ("createdBy")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_templates_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE
      )
    `);

    // Canvas templates indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_category"
      ON "canvas_templates" ("category")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_is_public"
      ON "canvas_templates" ("isPublic")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_is_official"
      ON "canvas_templates" ("isOfficial")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_workspace"
      ON "canvas_templates" ("workspaceId")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_created_by"
      ON "canvas_templates" ("createdBy")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_usage_count"
      ON "canvas_templates" ("usageCount" DESC)
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_created_at"
      ON "canvas_templates" ("createdAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_deleted_at"
      ON "canvas_templates" ("deletedAt")
      WHERE "deletedAt" IS NULL
    `);

    // GIN index for tags array search
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_tags_gin"
      ON "canvas_templates" USING GIN ("tags")
      WHERE "deletedAt" IS NULL
    `);

    // GIN index for canvasData JSONB queries
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_canvas_data_gin"
      ON "canvas_templates" USING GIN ("canvasData" jsonb_path_ops)
    `);

    // Composite index for public templates by category and popularity
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_public_category_usage"
      ON "canvas_templates" ("isPublic", "category", "usageCount" DESC)
      WHERE "deletedAt" IS NULL AND "isPublic" = true
    `);

    // Composite index for workspace templates
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_workspace_category"
      ON "canvas_templates" ("workspaceId", "category")
      WHERE "deletedAt" IS NULL AND "workspaceId" IS NOT NULL
    `);

    // ==========================================
    // CREATE IMPORT_HISTORY TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "import_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "canvasId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "sourceType" "import_source_type_enum" NOT NULL,
        "sourceFormat" "import_source_format_enum" NOT NULL,
        "originalFilename" VARCHAR(255),
        "fileSize" INTEGER,
        "status" "import_status_enum" NOT NULL DEFAULT 'pending',
        "errorMessage" TEXT,
        "nodesImported" INTEGER NOT NULL DEFAULT 0,
        "edgesImported" INTEGER NOT NULL DEFAULT 0,
        "importedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "FK_import_history_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_import_history_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Import history indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_canvas"
      ON "import_history" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_user"
      ON "import_history" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_status"
      ON "import_history" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_source_type"
      ON "import_history" ("sourceType")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_source_format"
      ON "import_history" ("sourceFormat")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_created_at"
      ON "import_history" ("createdAt" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_user_created_at"
      ON "import_history" ("userId", "createdAt" DESC)
    `);

    // Composite index for finding pending imports
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_import_history_status_created_at"
      ON "import_history" ("status", "createdAt")
      WHERE "status" IN ('pending', 'processing')
    `);

    // ==========================================
    // ADD CONSTRAINTS
    // ==========================================

    // Ensure file size is positive when provided
    await queryRunner.query(`
      ALTER TABLE "import_history"
      ADD CONSTRAINT "CHK_import_history_file_size_positive"
      CHECK ("fileSize" IS NULL OR "fileSize" >= 0)
    `);

    // Ensure nodes and edges imported are non-negative
    await queryRunner.query(`
      ALTER TABLE "import_history"
      ADD CONSTRAINT "CHK_import_history_nodes_non_negative"
      CHECK ("nodesImported" >= 0)
    `);

    await queryRunner.query(`
      ALTER TABLE "import_history"
      ADD CONSTRAINT "CHK_import_history_edges_non_negative"
      CHECK ("edgesImported" >= 0)
    `);

    // Ensure usage count is non-negative
    await queryRunner.query(`
      ALTER TABLE "canvas_templates"
      ADD CONSTRAINT "CHK_canvas_templates_usage_count_non_negative"
      CHECK ("usageCount" >= 0)
    `);

    // ==========================================
    // CREATE TRIGGER FOR UPDATED_AT
    // ==========================================

    // Function for auto-updating updatedAt timestamp
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION trigger_set_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW."updatedAt" = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Trigger for export_settings
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "set_export_settings_updated_at" ON "export_settings"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "set_export_settings_updated_at"
      BEFORE UPDATE ON "export_settings"
      FOR EACH ROW
      EXECUTE FUNCTION trigger_set_updated_at()
    `);

    // Trigger for canvas_templates
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "set_canvas_templates_updated_at" ON "canvas_templates"
    `);

    await queryRunner.query(`
      CREATE TRIGGER "set_canvas_templates_updated_at"
      BEFORE UPDATE ON "canvas_templates"
      FOR EACH ROW
      EXECUTE FUNCTION trigger_set_updated_at()
    `);

    // ==========================================
    // CREATE HELPER FUNCTION FOR TEMPLATE USAGE
    // ==========================================

    // Function to increment template usage count
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION increment_template_usage(p_template_id UUID)
      RETURNS INTEGER AS $$
      DECLARE
        v_new_count INTEGER;
      BEGIN
        UPDATE canvas_templates
        SET "usageCount" = "usageCount" + 1
        WHERE id = p_template_id
          AND "deletedAt" IS NULL
        RETURNING "usageCount" INTO v_new_count;

        RETURN COALESCE(v_new_count, 0);
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to get popular templates by category
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_popular_templates(
        p_category VARCHAR DEFAULT NULL,
        p_limit INTEGER DEFAULT 10,
        p_is_public BOOLEAN DEFAULT true
      )
      RETURNS TABLE(
        id UUID,
        name VARCHAR,
        description TEXT,
        category VARCHAR,
        thumbnail_url VARCHAR,
        is_official BOOLEAN,
        usage_count INTEGER,
        tags VARCHAR[],
        created_by UUID
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          t.id,
          t.name,
          t.description,
          t.category,
          t."thumbnailUrl" AS thumbnail_url,
          t."isOfficial" AS is_official,
          t."usageCount" AS usage_count,
          t.tags,
          t."createdBy" AS created_by
        FROM canvas_templates t
        WHERE t."deletedAt" IS NULL
          AND (p_is_public IS NULL OR t."isPublic" = p_is_public)
          AND (p_category IS NULL OR t.category = p_category)
        ORDER BY t."usageCount" DESC, t."createdAt" DESC
        LIMIT p_limit;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to search templates by tags
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION search_templates_by_tags(
        p_tags VARCHAR[],
        p_workspace_id UUID DEFAULT NULL,
        p_limit INTEGER DEFAULT 20
      )
      RETURNS TABLE(
        id UUID,
        name VARCHAR,
        category VARCHAR,
        usage_count INTEGER,
        matched_tags VARCHAR[]
      ) AS $$
      BEGIN
        RETURN QUERY
        SELECT
          t.id,
          t.name,
          t.category,
          t."usageCount" AS usage_count,
          t.tags & p_tags AS matched_tags
        FROM canvas_templates t
        WHERE t."deletedAt" IS NULL
          AND t.tags && p_tags
          AND (
            t."isPublic" = true
            OR (p_workspace_id IS NOT NULL AND t."workspaceId" = p_workspace_id)
          )
        ORDER BY array_length(t.tags & p_tags, 1) DESC, t."usageCount" DESC
        LIMIT p_limit;
      END;
      $$ LANGUAGE plpgsql
    `);

    // ==========================================
    // ADD COMMENTS FOR DOCUMENTATION
    // ==========================================

    await queryRunner.query(`
      COMMENT ON TABLE "export_settings" IS 'User-specific export preferences per canvas and format'
    `);

    await queryRunner.query(`
      COMMENT ON TABLE "canvas_templates" IS 'Reusable canvas templates with categories and tags'
    `);

    await queryRunner.query(`
      COMMENT ON TABLE "import_history" IS 'Audit trail of canvas import operations'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "export_settings"."settings" IS 'Format-specific export settings (PNG: width/height/scale, PDF: pageSize/margins, etc.)'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "canvas_templates"."canvasData" IS 'Template canvas data including nodes, edges, viewport, and settings'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "canvas_templates"."isOfficial" IS 'Templates curated and verified by administrators'
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "import_history"."importedAt" IS 'Timestamp when import was successfully completed'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // DROP HELPER FUNCTIONS
    // ==========================================
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS search_templates_by_tags(VARCHAR[], UUID, INTEGER)`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS get_popular_templates(VARCHAR, INTEGER, BOOLEAN)`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS increment_template_usage(UUID)`);

    // ==========================================
    // DROP TRIGGERS
    // ==========================================
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "set_canvas_templates_updated_at" ON "canvas_templates"`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "set_export_settings_updated_at" ON "export_settings"`,
    );
    // Note: trigger_set_updated_at function may be used by other tables, so we don't drop it

    // ==========================================
    // DROP TABLES
    // ==========================================
    await queryRunner.query(`DROP TABLE IF EXISTS "import_history" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_templates" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "export_settings" CASCADE`);

    // ==========================================
    // DROP ENUM TYPES
    // ==========================================
    await queryRunner.query(`DROP TYPE IF EXISTS "import_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "import_source_format_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "import_source_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "export_format_enum"`);
  }
}
