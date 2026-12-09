import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: Create canvas_templates table
 *
 * Phase 3-B: Canvas Template feature
 * - Core table for reusable canvas templates
 * - Official templates (회의록, OKR, 브레인스토밍, 프로젝트 로드맵, 유저저니맵, 제품 로드맵)
 * - User-created templates (Pro feature: save-as-template)
 */
export class CreateCanvasTemplatesTable1773600000000 implements MigrationInterface {
  name = 'CreateCanvasTemplatesTable1773600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "canvas_templates" (
        "id"            UUID NOT NULL DEFAULT uuid_generate_v4(),
        "name"          VARCHAR(255) NOT NULL,
        "description"   TEXT,
        "category"      VARCHAR(100) NOT NULL,
        "thumbnailUrl"  VARCHAR(500),
        "canvasData"    JSONB NOT NULL DEFAULT '{"nodes":[],"edges":[],"viewport":{"x":0,"y":0,"zoom":1}}',
        "isPublic"      BOOLEAN NOT NULL DEFAULT false,
        "isOfficial"    BOOLEAN NOT NULL DEFAULT false,
        "isPremium"     BOOLEAN NOT NULL DEFAULT false,
        "usageCount"    INTEGER NOT NULL DEFAULT 0,
        "createdBy"     UUID NOT NULL,
        "workspaceId"   UUID,
        "tags"          VARCHAR[] DEFAULT NULL,
        "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
        "deletedAt"     TIMESTAMPTZ,
        CONSTRAINT "PK_canvas_templates" PRIMARY KEY ("id"),
        CONSTRAINT "FK_canvas_templates_creator"
          FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_canvas_templates_workspace"
          FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "canvas_templates"
      ADD COLUMN IF NOT EXISTS "isPremium" BOOLEAN NOT NULL DEFAULT false
    `);

    // Standard B-tree indexes
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_category"    ON "canvas_templates" ("category")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_isPublic"    ON "canvas_templates" ("isPublic")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_isOfficial"  ON "canvas_templates" ("isOfficial")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_workspaceId" ON "canvas_templates" ("workspaceId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_createdBy"   ON "canvas_templates" ("createdBy")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_usageCount"  ON "canvas_templates" ("usageCount" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_createdAt"   ON "canvas_templates" ("createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_deletedAt"   ON "canvas_templates" ("deletedAt") WHERE "deletedAt" IS NULL`,
    );

    // GIN index for tags array search
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_tags" ON "canvas_templates" USING GIN ("tags")`,
    );

    // GIN index for jsonb canvasData search
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_canvas_templates_canvasData" ON "canvas_templates" USING GIN ("canvasData")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "canvas_templates" CASCADE`);
  }
}
