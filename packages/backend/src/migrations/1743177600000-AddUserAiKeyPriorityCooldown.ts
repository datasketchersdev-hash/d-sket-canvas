import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #59: Add priority and cooldown_seconds columns to user_ai_keys
 */
export class AddUserAiKeyPriorityCooldown1743177600000 implements MigrationInterface {
  name = 'AddUserAiKeyPriorityCooldown1743177600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_ai_keys"
      ADD COLUMN IF NOT EXISTS "priority" integer NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "user_ai_keys"
      ADD COLUMN IF NOT EXISTS "cooldown_seconds" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user_ai_keys" DROP COLUMN IF EXISTS "cooldown_seconds"`);
    await queryRunner.query(`ALTER TABLE "user_ai_keys" DROP COLUMN IF EXISTS "priority"`);
  }
}
