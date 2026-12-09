import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 7: Permissions & Sharing
 *
 * Creates the following tables:
 * - teams: Collaborative groups within workspaces
 * - team_members: User-team relationships
 * - workspace_members: User-workspace relationships
 * - canvas_permissions: Fine-grained canvas access control
 * - invitations: Pending invitations to workspaces/teams/canvases
 * - share_links: Public or password-protected share links
 *
 * Updates:
 * - workspaces: Add slug, logo_url, deleted_at columns
 *
 * Includes:
 * - ENUM types for roles
 * - Unique constraints for data integrity
 * - CHECK constraints for business logic
 * - Optimized indexes for common query patterns
 * - Foreign key constraints with proper CASCADE rules
 */
export class AddPermissionsAndSharing1707100000000 implements MigrationInterface {
  name = 'AddPermissionsAndSharing1707100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUM TYPES
    // ==========================================

    // Team member role enum
    await queryRunner.query(`
      CREATE TYPE "team_member_role_enum" AS ENUM ('owner', 'admin', 'member')
    `);

    // Workspace member role enum
    await queryRunner.query(`
      CREATE TYPE "workspace_member_role_enum" AS ENUM ('owner', 'admin', 'member', 'guest')
    `);

    // Canvas permission role enum
    await queryRunner.query(`
      CREATE TYPE "canvas_permission_role_enum" AS ENUM ('owner', 'editor', 'commenter', 'viewer')
    `);

    // Share link role enum
    await queryRunner.query(`
      CREATE TYPE "share_link_role_enum" AS ENUM ('editor', 'commenter', 'viewer')
    `);

    // ==========================================
    // UPDATE WORKSPACES TABLE
    // ==========================================

    // Add slug column
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ADD COLUMN "slug" VARCHAR(100)
    `);

    // Populate slug with owner_id for existing workspaces
    await queryRunner.query(`
      UPDATE "workspaces"
      SET "slug" = "ownerId"::TEXT
      WHERE "slug" IS NULL
    `);

    // Make slug NOT NULL and add unique index
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ALTER COLUMN "slug" SET NOT NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_workspaces_slug" ON "workspaces" ("slug")
    `);

    // Add logo_url column
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ADD COLUMN "logoUrl" VARCHAR(500)
    `);

    // Add deleted_at column for soft delete
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ADD COLUMN "deletedAt" TIMESTAMP WITH TIME ZONE
    `);

    // Rename name column constraint (VARCHAR 255 -> 100)
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ALTER COLUMN "name" TYPE VARCHAR(100)
    `);

    // ==========================================
    // CREATE TEAMS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "teams" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "workspaceId" UUID NOT NULL,
        "name" VARCHAR(100) NOT NULL,
        "description" TEXT,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_teams_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE
      )
    `);

    // Teams indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_teams_workspaceId" ON "teams" ("workspaceId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_teams_createdAt" ON "teams" ("createdAt")
    `);

    // ==========================================
    // CREATE TEAM_MEMBERS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "team_members" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "teamId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "role" "team_member_role_enum" DEFAULT 'member' NOT NULL,
        "joinedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "invitedBy" UUID,
        CONSTRAINT "FK_team_members_team" FOREIGN KEY ("teamId")
          REFERENCES "teams"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_team_members_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_team_members_inviter" FOREIGN KEY ("invitedBy")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    // Team members indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_team_members_team_user"
      ON "team_members" ("teamId", "userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_team_members_userId" ON "team_members" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_team_members_teamId" ON "team_members" ("teamId")
    `);

    // ==========================================
    // CREATE WORKSPACE_MEMBERS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "workspace_members" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "workspaceId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "role" "workspace_member_role_enum" DEFAULT 'member' NOT NULL,
        "joinedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "invitedBy" UUID,
        CONSTRAINT "FK_workspace_members_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_workspace_members_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_workspace_members_inviter" FOREIGN KEY ("invitedBy")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    // Workspace members indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_workspace_members_workspace_user"
      ON "workspace_members" ("workspaceId", "userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_workspace_members_userId" ON "workspace_members" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_workspace_members_workspaceId" ON "workspace_members" ("workspaceId")
    `);

    // ==========================================
    // CREATE CANVAS_PERMISSIONS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "canvas_permissions" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "userId" UUID,
        "teamId" UUID,
        "role" "canvas_permission_role_enum" DEFAULT 'viewer' NOT NULL,
        "grantedBy" UUID NOT NULL,
        "grantedAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "FK_canvas_permissions_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_permissions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_permissions_team" FOREIGN KEY ("teamId")
          REFERENCES "teams"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_permissions_granter" FOREIGN KEY ("grantedBy")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_canvas_permissions_user_or_team"
          CHECK ("userId" IS NOT NULL OR "teamId" IS NOT NULL)
      )
    `);

    // Canvas permissions indexes
    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_permissions_canvasId" ON "canvas_permissions" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_permissions_userId" ON "canvas_permissions" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_permissions_teamId" ON "canvas_permissions" ("teamId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_permissions_canvas_user"
      ON "canvas_permissions" ("canvasId", "userId")
      WHERE "userId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_canvas_permissions_canvas_team"
      ON "canvas_permissions" ("canvasId", "teamId")
      WHERE "teamId" IS NOT NULL
    `);

    // ==========================================
    // CREATE INVITATIONS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "invitations" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "workspaceId" UUID,
        "teamId" UUID,
        "canvasId" UUID,
        "email" VARCHAR(255) NOT NULL,
        "role" VARCHAR(50) NOT NULL,
        "token" VARCHAR(100) NOT NULL,
        "invitedBy" UUID NOT NULL,
        "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "acceptedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_invitations_workspace" FOREIGN KEY ("workspaceId")
          REFERENCES "workspaces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_invitations_team" FOREIGN KEY ("teamId")
          REFERENCES "teams"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_invitations_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_invitations_inviter" FOREIGN KEY ("invitedBy")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Invitations indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_invitations_token" ON "invitations" ("token")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_invitations_email" ON "invitations" ("email")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_invitations_expiresAt" ON "invitations" ("expiresAt")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_invitations_workspaceId" ON "invitations" ("workspaceId")
      WHERE "workspaceId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_invitations_teamId" ON "invitations" ("teamId")
      WHERE "teamId" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_invitations_canvasId" ON "invitations" ("canvasId")
      WHERE "canvasId" IS NOT NULL
    `);

    // ==========================================
    // CREATE SHARE_LINKS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "share_links" (
        "id" UUID DEFAULT gen_random_uuid() PRIMARY KEY,
        "canvasId" UUID NOT NULL,
        "token" VARCHAR(100) NOT NULL,
        "role" "share_link_role_enum" DEFAULT 'viewer' NOT NULL,
        "passwordHash" VARCHAR(255),
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        "maxUses" INTEGER,
        "useCount" INTEGER DEFAULT 0 NOT NULL,
        "isActive" BOOLEAN DEFAULT true NOT NULL,
        "createdBy" UUID NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
        CONSTRAINT "FK_share_links_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_share_links_creator" FOREIGN KEY ("createdBy")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Share links indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_share_links_token" ON "share_links" ("token")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_share_links_canvasId" ON "share_links" ("canvasId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_share_links_isActive" ON "share_links" ("isActive")
      WHERE "isActive" = true
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_share_links_canvas_active"
      ON "share_links" ("canvasId", "isActive")
    `);

    // ==========================================
    // ADD TRIGGERS FOR updated_at
    // ==========================================

    await queryRunner.query(`
      CREATE TRIGGER "update_teams_updated_at"
      BEFORE UPDATE ON "teams"
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column()
    `);

    // ==========================================
    // HELPER FUNCTIONS
    // ==========================================

    // Function to check canvas access for a user
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION check_canvas_access(
        p_canvas_id UUID,
        p_user_id UUID,
        p_required_role "canvas_permission_role_enum"
      ) RETURNS BOOLEAN AS $$
      DECLARE
        v_owner_id UUID;
        v_role "canvas_permission_role_enum";
        v_is_public BOOLEAN;
        v_role_level INTEGER;
        v_required_level INTEGER;
      BEGIN
        -- Check if user is the owner
        SELECT "ownerId", "isPublic" INTO v_owner_id, v_is_public
        FROM canvases WHERE id = p_canvas_id;

        IF v_owner_id = p_user_id THEN
          RETURN TRUE;
        END IF;

        -- Map role to level for comparison
        v_required_level := CASE p_required_role
          WHEN 'owner' THEN 4
          WHEN 'editor' THEN 3
          WHEN 'commenter' THEN 2
          WHEN 'viewer' THEN 1
        END;

        -- Check direct user permission
        SELECT role INTO v_role
        FROM canvas_permissions
        WHERE "canvasId" = p_canvas_id
          AND "userId" = p_user_id
          AND ("expiresAt" IS NULL OR "expiresAt" > NOW());

        IF v_role IS NOT NULL THEN
          v_role_level := CASE v_role
            WHEN 'owner' THEN 4
            WHEN 'editor' THEN 3
            WHEN 'commenter' THEN 2
            WHEN 'viewer' THEN 1
          END;
          IF v_role_level >= v_required_level THEN
            RETURN TRUE;
          END IF;
        END IF;

        -- Check team permissions
        SELECT MAX(CASE cp.role
            WHEN 'owner' THEN 4
            WHEN 'editor' THEN 3
            WHEN 'commenter' THEN 2
            WHEN 'viewer' THEN 1
          END) INTO v_role_level
        FROM canvas_permissions cp
        JOIN team_members tm ON cp."teamId" = tm."teamId"
        WHERE cp."canvasId" = p_canvas_id
          AND tm."userId" = p_user_id
          AND (cp."expiresAt" IS NULL OR cp."expiresAt" > NOW());

        IF v_role_level IS NOT NULL AND v_role_level >= v_required_level THEN
          RETURN TRUE;
        END IF;

        -- Check if canvas is public and viewer access is requested
        IF v_is_public AND p_required_role = 'viewer' THEN
          RETURN TRUE;
        END IF;

        RETURN FALSE;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to cleanup expired invitations
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_expired_invitations()
      RETURNS INTEGER AS $$
      DECLARE
        v_deleted INTEGER;
      BEGIN
        WITH deleted AS (
          DELETE FROM invitations
          WHERE "expiresAt" < NOW()
            AND "acceptedAt" IS NULL
          RETURNING id
        )
        SELECT COUNT(*) INTO v_deleted FROM deleted;

        RETURN v_deleted;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to cleanup expired share links
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION cleanup_expired_share_links()
      RETURNS INTEGER AS $$
      DECLARE
        v_updated INTEGER;
      BEGIN
        WITH updated AS (
          UPDATE share_links
          SET "isActive" = false
          WHERE "isActive" = true
            AND (
              ("expiresAt" IS NOT NULL AND "expiresAt" < NOW())
              OR ("maxUses" IS NOT NULL AND "useCount" >= "maxUses")
            )
          RETURNING id
        )
        SELECT COUNT(*) INTO v_updated FROM updated;

        RETURN v_updated;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Function to auto-create workspace membership for owner
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION auto_create_workspace_owner_membership()
      RETURNS TRIGGER AS $$
      BEGIN
        INSERT INTO workspace_members ("workspaceId", "userId", "role", "joinedAt")
        VALUES (NEW.id, NEW."ownerId", 'owner', NOW())
        ON CONFLICT ("workspaceId", "userId") DO NOTHING;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trigger_auto_workspace_owner"
      AFTER INSERT ON "workspaces"
      FOR EACH ROW
      EXECUTE FUNCTION auto_create_workspace_owner_membership()
    `);

    // Migrate existing workspaces to have owner membership
    await queryRunner.query(`
      INSERT INTO workspace_members ("workspaceId", "userId", "role", "joinedAt")
      SELECT id, "ownerId", 'owner', "createdAt"
      FROM workspaces
      ON CONFLICT ("workspaceId", "userId") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop triggers
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trigger_auto_workspace_owner" ON "workspaces"`,
    );
    await queryRunner.query(`DROP TRIGGER IF EXISTS "update_teams_updated_at" ON "teams"`);

    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS auto_create_workspace_owner_membership()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_expired_share_links()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_expired_invitations()`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS check_canvas_access(UUID, UUID, "canvas_permission_role_enum")`,
    );

    // Drop tables in reverse order (respecting foreign keys)
    await queryRunner.query(`DROP TABLE IF EXISTS "share_links" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "invitations" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_permissions" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspace_members" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "team_members" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "teams" CASCADE`);

    // Revert workspaces table changes
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_workspaces_slug"`);
    await queryRunner.query(`ALTER TABLE "workspaces" DROP COLUMN IF EXISTS "deletedAt"`);
    await queryRunner.query(`ALTER TABLE "workspaces" DROP COLUMN IF EXISTS "logoUrl"`);
    await queryRunner.query(`ALTER TABLE "workspaces" DROP COLUMN IF EXISTS "slug"`);
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ALTER COLUMN "name" TYPE VARCHAR(255)
    `);

    // Drop enums
    await queryRunner.query(`DROP TYPE IF EXISTS "share_link_role_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "canvas_permission_role_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "workspace_member_role_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "team_member_role_enum"`);
  }
}
