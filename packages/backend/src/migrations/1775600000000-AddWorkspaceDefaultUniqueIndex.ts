import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #377: Prevent duplicate default workspaces per user.
 * Partial unique index: only one row with isDefault=true per ownerId.
 */
export class AddWorkspaceDefaultUniqueIndex1775600000000 implements MigrationInterface {
  name = 'AddWorkspaceDefaultUniqueIndex1775600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_workspaces_owner_default"
      ON "workspaces" ("ownerId")
      WHERE "isDefault" = true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_workspaces_owner_default"`);
  }
}
