import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial database schema migration for D-Sket Canvas
 *
 * Creates the following tables:
 * - users: User accounts with OAuth support
 * - workspaces: Organizational containers for folders
 * - folders: Hierarchical folder structure with materialized path
 * - canvases: Canvas documents with JSONB nodes/edges
 *
 * Includes:
 * - UUID primary keys for all tables
 * - Proper foreign key constraints with cascade rules
 * - GIN indexes for JSONB columns (nodes, edges)
 * - B-tree indexes for common query patterns
 * - Timestamp columns with timezone support
 */
export class InitialSchema1706500000000 implements MigrationInterface {
  name = 'InitialSchema1706500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create auth_provider enum
    await queryRunner.query(`
      CREATE TYPE "auth_provider_enum" AS ENUM ('local', 'google', 'github', 'kakao')
    `);

    // Create canvas_status enum
    await queryRunner.query(`
      CREATE TYPE "canvas_status_enum" AS ENUM ('active', 'archived', 'deleted')
    `);

    // ==========================================
    // CREATE USERS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "email" VARCHAR(255) NOT NULL,
        "name" VARCHAR(100) NOT NULL,
        "avatar" VARCHAR(500),
        "provider" "auth_provider_enum" DEFAULT 'local' NOT NULL,
        "providerId" VARCHAR(255),
        "passwordHash" VARCHAR(255),
        "emailVerified" BOOLEAN DEFAULT false NOT NULL,
        "credits" INTEGER DEFAULT 100 NOT NULL,
        "preferences" JSONB DEFAULT '{}' NOT NULL,
        "lastLoginAt" TIMESTAMP,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
      )
    `);

    // Users indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_users_email" ON "users" ("email")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_users_provider_providerId"
      ON "users" ("provider", "providerId")
      WHERE "providerId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_users_createdAt" ON "users" ("createdAt")
    `);

    // ==========================================
    // CREATE WORKSPACES TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "workspaces" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "name" VARCHAR(255) NOT NULL,
        "description" TEXT,
        "ownerId" UUID NOT NULL,
        "iconUrl" VARCHAR(500),
        "settings" JSONB DEFAULT '{"features":{"publicSharing":true,"aiGeneration":true,"collaboration":true}}' NOT NULL,
        "isDefault" BOOLEAN DEFAULT false NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_workspaces_owner" FOREIGN KEY ("ownerId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Workspaces indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_workspaces_ownerId" ON "workspaces" ("ownerId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_workspaces_createdAt" ON "workspaces" ("createdAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_workspaces_name_ownerId" ON "workspaces" ("name", "ownerId")
    `);

    // ==========================================
    // CREATE FOLDERS TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "folders" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "name" VARCHAR(255) NOT NULL,
        "workspaceId" UUID NOT NULL,
        "parentId" UUID,
        "path" VARCHAR(2000) DEFAULT '/' NOT NULL,
        "iconUrl" VARCHAR(500),
        "color" VARCHAR(7),
        "sortOrder" INTEGER DEFAULT 0 NOT NULL,
        "isArchived" BOOLEAN DEFAULT false NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_folders_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_folders_parent" FOREIGN KEY ("parentId")
          REFERENCES "folders"("id") ON DELETE CASCADE
      )
    `);

    // Folders indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_folders_workspaceId" ON "folders" ("workspaceId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_folders_parentId" ON "folders" ("parentId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_folders_path" ON "folders" ("path")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_folders_workspace_name_parent"
      ON "folders" ("workspaceId", "name", "parentId")
    `);

    // Index for finding all descendants using path prefix match
    await queryRunner.query(`
      CREATE INDEX "IDX_folders_path_prefix"
      ON "folders" ("path" varchar_pattern_ops)
    `);

    // ==========================================
    // CREATE CANVASES TABLE
    // ==========================================
    await queryRunner.query(`
      CREATE TABLE "canvases" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "name" VARCHAR(255) NOT NULL,
        "description" TEXT,
        "ownerId" UUID NOT NULL,
        "folderId" UUID,
        "nodes" JSONB DEFAULT '[]' NOT NULL,
        "edges" JSONB DEFAULT '[]' NOT NULL,
        "viewport" JSONB DEFAULT '{"x":0,"y":0,"zoom":1}' NOT NULL,
        "settings" JSONB DEFAULT '{"gridEnabled":true,"gridSize":20,"snapToGrid":false,"showMinimap":false,"defaultNodeWidth":250,"defaultNodeHeight":120,"theme":"auto"}' NOT NULL,
        "status" "canvas_status_enum" DEFAULT 'active' NOT NULL,
        "isPublic" BOOLEAN DEFAULT false NOT NULL,
        "publicSlug" VARCHAR(100),
        "thumbnailUrl" VARCHAR(500),
        "version" INTEGER DEFAULT 0 NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_canvases_owner" FOREIGN KEY ("ownerId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvases_folder" FOREIGN KEY ("folderId")
          REFERENCES "folders"("id") ON DELETE SET NULL
      )
    `);

    // Canvases indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_ownerId_status" ON "canvases" ("ownerId", "status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_folderId" ON "canvases" ("folderId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_updatedAt" ON "canvases" ("updatedAt")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_canvases_publicSlug"
      ON "canvases" ("publicSlug")
      WHERE "publicSlug" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_isPublic" ON "canvases" ("isPublic")
    `);

    // ==========================================
    // GIN INDEXES FOR JSONB COLUMNS
    // ==========================================

    // GIN index for nodes array - enables efficient queries on node properties
    // Useful for: finding canvases with specific node types, searching node text
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_nodes_gin"
      ON "canvases" USING GIN ("nodes" jsonb_path_ops)
    `);

    // GIN index for edges array - enables efficient queries on edge properties
    // Useful for: finding canvases with specific connections
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_edges_gin"
      ON "canvases" USING GIN ("edges" jsonb_path_ops)
    `);

    // GIN index for canvas settings - enables queries on settings properties
    await queryRunner.query(`
      CREATE INDEX "IDX_canvases_settings_gin"
      ON "canvases" USING GIN ("settings" jsonb_path_ops)
    `);

    // GIN index for user preferences
    await queryRunner.query(`
      CREATE INDEX "IDX_users_preferences_gin"
      ON "users" USING GIN ("preferences" jsonb_path_ops)
    `);

    // GIN index for workspace settings
    await queryRunner.query(`
      CREATE INDEX "IDX_workspaces_settings_gin"
      ON "workspaces" USING GIN ("settings" jsonb_path_ops)
    `);

    // ==========================================
    // TRIGGER FOR AUTO-UPDATING updatedAt
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW."updatedAt" = NOW();
        RETURN NEW;
      END;
      $$ language 'plpgsql'
    `);

    // Apply trigger to all tables
    const tables = ['users', 'workspaces', 'folders', 'canvases'];
    for (const table of tables) {
      await queryRunner.query(`
        CREATE TRIGGER "update_${table}_updated_at"
        BEFORE UPDATE ON "${table}"
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column()
      `);
    }

    // ==========================================
    // HELPER FUNCTION FOR FOLDER PATH UPDATES
    // ==========================================
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_folder_descendant_paths()
      RETURNS TRIGGER AS $$
      DECLARE
        old_full_path VARCHAR(2000);
        new_full_path VARCHAR(2000);
      BEGIN
        -- Calculate old and new full paths
        old_full_path := OLD.path || OLD.id || '/';
        new_full_path := NEW.path || NEW.id || '/';

        -- Update all descendants' paths
        IF old_full_path != new_full_path THEN
          UPDATE folders
          SET path = new_full_path || SUBSTRING(path FROM LENGTH(old_full_path) + 1)
          WHERE path LIKE old_full_path || '%';
        END IF;

        RETURN NEW;
      END;
      $$ language 'plpgsql'
    `);

    await queryRunner.query(`
      CREATE TRIGGER "update_folder_paths"
      AFTER UPDATE OF "path", "parentId" ON "folders"
      FOR EACH ROW
      WHEN (OLD.path IS DISTINCT FROM NEW.path OR OLD."parentId" IS DISTINCT FROM NEW."parentId")
      EXECUTE FUNCTION update_folder_descendant_paths()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop triggers first
    const tables = ['users', 'workspaces', 'folders', 'canvases'];
    for (const table of tables) {
      await queryRunner.query(`DROP TRIGGER IF EXISTS "update_${table}_updated_at" ON "${table}"`);
    }

    await queryRunner.query(`DROP TRIGGER IF EXISTS "update_folder_paths" ON "folders"`);

    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_updated_at_column()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_folder_descendant_paths()`);

    // Drop tables in reverse order (respecting foreign keys)
    await queryRunner.query(`DROP TABLE IF EXISTS "canvases" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "folders" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspaces" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users" CASCADE`);

    // Drop enums
    await queryRunner.query(`DROP TYPE IF EXISTS "canvas_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "auth_provider_enum"`);
  }
}
