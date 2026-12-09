import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSpeechLanguageToUsers1775000000000 implements MigrationInterface {
  name = 'AddSpeechLanguageToUsers1775000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."users_speechlanguage_enum" AS ENUM('ko', 'en', 'ja')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "speechLanguage" "public"."users_speechlanguage_enum" NOT NULL DEFAULT 'ko'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "speechLanguage"`);
    await queryRunner.query(`DROP TYPE "public"."users_speechlanguage_enum"`);
  }
}
