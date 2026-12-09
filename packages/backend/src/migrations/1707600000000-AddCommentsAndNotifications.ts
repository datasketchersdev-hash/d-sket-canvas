import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 10: Comments, Reactions, and Notifications
 *
 * This migration adds:
 * - comments table for discussions on canvas elements
 * - reactions table for emoji reactions on comments
 * - mentions table for @mention tracking
 * - notifications table for user notifications
 * - ENUM types for status, types, and priorities
 * - Comprehensive indexes for common query patterns
 * - Foreign key constraints for data integrity
 *
 * Features:
 * - Threaded comments with parent-child relationship
 * - Position-based comments on canvas
 * - Node/edge specific comments
 * - Emoji reactions with user uniqueness
 * - @mention tracking with notifications
 * - Notification priority and read status
 */
export class AddCommentsAndNotifications1707600000000 implements MigrationInterface {
  name = 'AddCommentsAndNotifications1707600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUM TYPES
    // ==========================================

    // Comment status enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "comment_status_enum" AS ENUM ('active', 'resolved', 'deleted');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Comment target type enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "comment_target_type_enum" AS ENUM ('canvas', 'node', 'edge');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Notification type enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "notification_type_enum" AS ENUM (
          'comment_reply',
          'comment_mention',
          'comment_reaction',
          'comment_resolved',
          'canvas_shared',
          'canvas_comment',
          'team_invite',
          'workspace_invite',
          'system'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Notification priority enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "notification_priority_enum" AS ENUM ('low', 'normal', 'high');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // ==========================================
    // CREATE COMMENTS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "comments" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "content" TEXT NOT NULL,
        "canvasId" UUID NOT NULL,
        "authorId" UUID NOT NULL,
        "parentId" UUID,
        "targetType" "comment_target_type_enum" NOT NULL DEFAULT 'canvas',
        "targetId" VARCHAR(255),
        "nodeId" VARCHAR(255),
        "position" JSONB,
        "status" "comment_status_enum" NOT NULL DEFAULT 'active',
        "resolvedById" UUID,
        "resolvedAt" TIMESTAMP WITH TIME ZONE,
        "isEdited" BOOLEAN NOT NULL DEFAULT false,
        "replyCount" INT NOT NULL DEFAULT 0,
        "reactionCount" INT NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,

        -- Foreign key constraints
        CONSTRAINT "FK_comments_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_comments_author" FOREIGN KEY ("authorId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_comments_parent" FOREIGN KEY ("parentId")
          REFERENCES "comments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_comments_resolved_by" FOREIGN KEY ("resolvedById")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    // Comments indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_canvas_created"
      ON "comments" ("canvasId", "createdAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_canvas_status"
      ON "comments" ("canvasId", "status")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_author"
      ON "comments" ("authorId")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_parent"
      ON "comments" ("parentId")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_target"
      ON "comments" ("targetType", "targetId")
      WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_node"
      ON "comments" ("nodeId")
      WHERE "nodeId" IS NOT NULL AND "deletedAt" IS NULL
    `);

    // ==========================================
    // CREATE REACTIONS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "reactions" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "commentId" UUID NOT NULL,
        "userId" UUID NOT NULL,
        "emoji" VARCHAR(50) NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        -- Foreign key constraints
        CONSTRAINT "FK_reactions_comment" FOREIGN KEY ("commentId")
          REFERENCES "comments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reactions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,

        -- Unique constraint: one reaction per user per emoji per comment
        CONSTRAINT "UQ_reactions_comment_user_emoji" UNIQUE ("commentId", "userId", "emoji")
      )
    `);

    // Reactions indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_reactions_comment"
      ON "reactions" ("commentId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_reactions_user"
      ON "reactions" ("userId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_reactions_emoji"
      ON "reactions" ("emoji")
    `);

    // ==========================================
    // CREATE MENTIONS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mentions" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "commentId" UUID NOT NULL,
        "mentionedUserId" UUID NOT NULL,
        "mentionedById" UUID NOT NULL,
        "startIndex" INT,
        "endIndex" INT,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        -- Foreign key constraints
        CONSTRAINT "FK_mentions_comment" FOREIGN KEY ("commentId")
          REFERENCES "comments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_mentions_mentioned_user" FOREIGN KEY ("mentionedUserId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_mentions_mentioned_by" FOREIGN KEY ("mentionedById")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Mentions indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_mentions_comment"
      ON "mentions" ("commentId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_mentions_mentioned_user"
      ON "mentions" ("mentionedUserId")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_mentions_mentioned_user_created"
      ON "mentions" ("mentionedUserId", "createdAt" DESC)
    `);

    // ==========================================
    // CREATE NOTIFICATIONS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "notifications" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" UUID NOT NULL,
        "type" "notification_type_enum" NOT NULL,
        "title" VARCHAR(255) NOT NULL,
        "message" TEXT,
        "data" JSONB NOT NULL DEFAULT '{}',
        "priority" "notification_priority_enum" NOT NULL DEFAULT 'normal',
        "isRead" BOOLEAN NOT NULL DEFAULT false,
        "readAt" TIMESTAMP WITH TIME ZONE,
        "emailSent" BOOLEAN NOT NULL DEFAULT false,
        "emailSentAt" TIMESTAMP WITH TIME ZONE,
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        -- Foreign key constraints
        CONSTRAINT "FK_notifications_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    // Notifications indexes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_user_created"
      ON "notifications" ("userId", "createdAt" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_user_unread"
      ON "notifications" ("userId", "isRead")
      WHERE "isRead" = false
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_user_type"
      ON "notifications" ("userId", "type")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_created"
      ON "notifications" ("createdAt" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_expires"
      ON "notifications" ("expiresAt")
      WHERE "expiresAt" IS NOT NULL
    `);

    // ==========================================
    // CREATE TRIGGERS
    // ==========================================

    // Trigger function for updating comment timestamps
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_comments_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW."updatedAt" = now();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "comments_updated_at_trigger" ON "comments";
      CREATE TRIGGER "comments_updated_at_trigger"
        BEFORE UPDATE ON "comments"
        FOR EACH ROW
        EXECUTE FUNCTION update_comments_updated_at();
    `);

    // Trigger function for updating reply count
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_comment_reply_count()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'INSERT' AND NEW."parentId" IS NOT NULL THEN
          UPDATE "comments"
          SET "replyCount" = "replyCount" + 1
          WHERE id = NEW."parentId";
        ELSIF TG_OP = 'DELETE' AND OLD."parentId" IS NOT NULL THEN
          UPDATE "comments"
          SET "replyCount" = GREATEST(0, "replyCount" - 1)
          WHERE id = OLD."parentId";
        END IF;
        RETURN COALESCE(NEW, OLD);
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "comments_reply_count_trigger" ON "comments";
      CREATE TRIGGER "comments_reply_count_trigger"
        AFTER INSERT OR DELETE ON "comments"
        FOR EACH ROW
        EXECUTE FUNCTION update_comment_reply_count();
    `);

    // Trigger function for updating reaction count
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_comment_reaction_count()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          UPDATE "comments"
          SET "reactionCount" = "reactionCount" + 1
          WHERE id = NEW."commentId";
        ELSIF TG_OP = 'DELETE' THEN
          UPDATE "comments"
          SET "reactionCount" = GREATEST(0, "reactionCount" - 1)
          WHERE id = OLD."commentId";
        END IF;
        RETURN COALESCE(NEW, OLD);
      END;
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "reactions_count_trigger" ON "reactions";
      CREATE TRIGGER "reactions_count_trigger"
        AFTER INSERT OR DELETE ON "reactions"
        FOR EACH ROW
        EXECUTE FUNCTION update_comment_reaction_count();
    `);

    // ==========================================
    // ADD COMMENTS
    // ==========================================

    await queryRunner.query(
      `COMMENT ON TABLE "comments" IS 'Discussion comments on canvas, nodes, or edges'`,
    );
    await queryRunner.query(`COMMENT ON TABLE "reactions" IS 'Emoji reactions on comments'`);
    await queryRunner.query(`COMMENT ON TABLE "mentions" IS '@mention tracking in comments'`);
    await queryRunner.query(
      `COMMENT ON TABLE "notifications" IS 'User notifications for mentions, reactions, etc.'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "comments"."position" IS 'Position on canvas for positioned comments (x, y coordinates)'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "comments"."replyCount" IS 'Denormalized count of replies for performance'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "comments"."reactionCount" IS 'Denormalized count of reactions for performance'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop triggers
    await queryRunner.query(`DROP TRIGGER IF EXISTS "reactions_count_trigger" ON "reactions"`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "comments_reply_count_trigger" ON "comments"`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "comments_updated_at_trigger" ON "comments"`);

    // Drop trigger functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_comment_reaction_count()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_comment_reply_count()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_comments_updated_at()`);

    // Drop indexes for notifications
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_expires"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_user_type"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_user_unread"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_notifications_user_created"`);

    // Drop indexes for mentions
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_mentions_mentioned_user_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_mentions_mentioned_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_mentions_comment"`);

    // Drop indexes for reactions
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reactions_emoji"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reactions_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reactions_comment"`);

    // Drop indexes for comments
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_node"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_target"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_parent"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_author"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_canvas_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_comments_canvas_created"`);

    // Drop tables
    await queryRunner.query(`DROP TABLE IF EXISTS "notifications"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mentions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reactions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "comments"`);

    // Drop enum types
    await queryRunner.query(`DROP TYPE IF EXISTS "notification_priority_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "notification_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "comment_target_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "comment_status_enum"`);
  }
}
