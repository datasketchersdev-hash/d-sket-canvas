import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 9: Files and Thumbnails
 *
 * This migration adds:
 * - files table for storing uploaded file metadata
 * - thumbnails table for storing generated thumbnails
 * - ENUM types for file type, status, thumbnail size, and format
 * - Comprehensive indexes for common query patterns
 * - Foreign key constraints for data integrity
 * - CHECK constraints for data validation
 *
 * Features:
 * - File deduplication via SHA-256 hash
 * - Soft delete support for files
 * - Multiple thumbnail sizes per file
 * - Support for images, videos, audio, and documents
 */
export class AddFilesAndThumbnails1707500000000 implements MigrationInterface {
  name = 'AddFilesAndThumbnails1707500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // CREATE ENUM TYPES
    // ==========================================

    // File type enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "file_type_enum" AS ENUM ('image', 'video', 'audio', 'document', 'other');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // File status enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "file_status_enum" AS ENUM ('pending', 'processing', 'completed', 'failed');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Thumbnail size enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "thumbnail_size_enum" AS ENUM ('small', 'medium', 'large');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Thumbnail format enum
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "thumbnail_format_enum" AS ENUM ('jpeg', 'png', 'webp');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // ==========================================
    // CREATE FILES TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "files" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "filename" VARCHAR(255) NOT NULL,
        "originalName" VARCHAR(255) NOT NULL,
        "mimeType" VARCHAR(100) NOT NULL,
        "type" "file_type_enum" NOT NULL DEFAULT 'other',
        "size" BIGINT NOT NULL,
        "path" VARCHAR(500) NOT NULL,
        "hash" VARCHAR(64) NOT NULL,
        "userId" UUID NOT NULL,
        "canvasId" UUID,
        "width" INT,
        "height" INT,
        "duration" INT,
        "status" "file_status_enum" NOT NULL DEFAULT 'pending',
        "metadata" JSONB NOT NULL DEFAULT '{}',
        "publicUrl" VARCHAR(500),
        "expiresAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,

        -- Foreign key constraints
        CONSTRAINT "FK_files_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_files_canvas" FOREIGN KEY ("canvasId")
          REFERENCES "canvases"("id") ON DELETE SET NULL,

        -- Check constraints
        CONSTRAINT "CHK_files_size_positive" CHECK ("size" > 0),
        CONSTRAINT "CHK_files_hash_length" CHECK (LENGTH("hash") = 64),
        CONSTRAINT "CHK_files_dimensions_positive" CHECK (
          ("width" IS NULL OR "width" >= 0) AND
          ("height" IS NULL OR "height" >= 0)
        ),
        CONSTRAINT "CHK_files_duration_positive" CHECK (
          "duration" IS NULL OR "duration" >= 0
        )
      )
    `);

    // ==========================================
    // CREATE FILES INDEXES
    // ==========================================

    // Index 1: User's files with creation time (most common query)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_user_created"
      ON "files" ("userId", "createdAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    // Index 2: Canvas files
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_canvas"
      ON "files" ("canvasId")
      WHERE "deletedAt" IS NULL
    `);

    // Index 3: Hash + User for deduplication (unique)
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_files_hash_user"
      ON "files" ("hash", "userId")
      WHERE "deletedAt" IS NULL
    `);

    // Index 4: MIME type filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_mime_type"
      ON "files" ("mimeType")
      WHERE "deletedAt" IS NULL
    `);

    // Index 5: File type filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_type"
      ON "files" ("type")
      WHERE "deletedAt" IS NULL
    `);

    // Index 6: Status for processing queue
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_status"
      ON "files" ("status")
      WHERE "deletedAt" IS NULL
    `);

    // Index 7: Creation time for sorting
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_created_at"
      ON "files" ("createdAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    // Index 8: Expiration for cleanup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_files_expires_at"
      ON "files" ("expiresAt")
      WHERE "expiresAt" IS NOT NULL AND "deletedAt" IS NULL
    `);

    // ==========================================
    // CREATE THUMBNAILS TABLE
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "thumbnails" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "fileId" UUID NOT NULL,
        "size" "thumbnail_size_enum" NOT NULL,
        "path" VARCHAR(500) NOT NULL,
        "width" INT NOT NULL,
        "height" INT NOT NULL,
        "format" "thumbnail_format_enum" NOT NULL DEFAULT 'webp',
        "fileSize" INT NOT NULL,
        "publicUrl" VARCHAR(500),
        "generatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

        -- Foreign key constraints
        CONSTRAINT "FK_thumbnails_file" FOREIGN KEY ("fileId")
          REFERENCES "files"("id") ON DELETE CASCADE,

        -- Check constraints
        CONSTRAINT "CHK_thumbnails_dimensions_positive" CHECK (
          "width" > 0 AND "height" > 0
        ),
        CONSTRAINT "CHK_thumbnails_file_size_positive" CHECK ("fileSize" > 0)
      )
    `);

    // ==========================================
    // CREATE THUMBNAILS INDEXES
    // ==========================================

    // Index 1: File + Size (unique, most common query)
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_thumbnails_file_size"
      ON "thumbnails" ("fileId", "size")
    `);

    // Index 2: File ID for cascade lookups
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_thumbnails_file_id"
      ON "thumbnails" ("fileId")
    `);

    // Index 3: Generation time for cleanup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_thumbnails_generated_at"
      ON "thumbnails" ("generatedAt" DESC)
    `);

    // ==========================================
    // CREATE TRIGGER FOR UPDATED_AT
    // ==========================================

    // Create or replace function for updating timestamp
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_files_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW."updatedAt" = now();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    // Create trigger for files table
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS "files_updated_at_trigger" ON "files";
      CREATE TRIGGER "files_updated_at_trigger"
        BEFORE UPDATE ON "files"
        FOR EACH ROW
        EXECUTE FUNCTION update_files_updated_at();
    `);

    // ==========================================
    // CREATE HELPER FUNCTIONS
    // ==========================================

    // Function to get file type from MIME type
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION get_file_type_from_mime(mime VARCHAR)
      RETURNS "file_type_enum" AS $$
      BEGIN
        IF mime LIKE 'image/%' THEN
          RETURN 'image';
        ELSIF mime LIKE 'video/%' THEN
          RETURN 'video';
        ELSIF mime LIKE 'audio/%' THEN
          RETURN 'audio';
        ELSIF mime LIKE 'application/pdf' OR
              mime LIKE 'application/msword' OR
              mime LIKE 'application/vnd.%' OR
              mime LIKE 'text/%' THEN
          RETURN 'document';
        ELSE
          RETURN 'other';
        END IF;
      END;
      $$ LANGUAGE plpgsql IMMUTABLE;
    `);

    // Function to check for duplicate files
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION check_duplicate_file(
        p_hash VARCHAR,
        p_user_id UUID
      )
      RETURNS UUID AS $$
      DECLARE
        v_file_id UUID;
      BEGIN
        SELECT id INTO v_file_id
        FROM files
        WHERE hash = p_hash
          AND "userId" = p_user_id
          AND "deletedAt" IS NULL
        LIMIT 1;

        RETURN v_file_id;
      END;
      $$ LANGUAGE plpgsql;
    `);

    // ==========================================
    // ADD COMMENTS
    // ==========================================

    await queryRunner.query(
      `COMMENT ON TABLE "files" IS 'Stores metadata for uploaded files including images, videos, audio, and documents'`,
    );
    await queryRunner.query(
      `COMMENT ON TABLE "thumbnails" IS 'Stores generated thumbnails for files in multiple sizes'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "files"."hash" IS 'SHA-256 hash of file content for deduplication'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "files"."path" IS 'Storage path/key in S3 or local filesystem'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "files"."metadata" IS 'Additional metadata including EXIF data, codec info, etc.'`,
    );
    await queryRunner.query(
      `COMMENT ON COLUMN "thumbnails"."size" IS 'Thumbnail size: small (150px), medium (400px), large (800px)'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop triggers and functions
    await queryRunner.query(`DROP TRIGGER IF EXISTS "files_updated_at_trigger" ON "files"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS update_files_updated_at()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS get_file_type_from_mime(VARCHAR)`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS check_duplicate_file(VARCHAR, UUID)`);

    // Drop indexes for thumbnails
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_thumbnails_generated_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_thumbnails_file_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_thumbnails_file_size"`);

    // Drop indexes for files
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_type"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_mime_type"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_hash_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_canvas"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_files_user_created"`);

    // Drop tables
    await queryRunner.query(`DROP TABLE IF EXISTS "thumbnails"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "files"`);

    // Drop enum types
    await queryRunner.query(`DROP TYPE IF EXISTS "thumbnail_format_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "thumbnail_size_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "file_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "file_type_enum"`);
  }
}
