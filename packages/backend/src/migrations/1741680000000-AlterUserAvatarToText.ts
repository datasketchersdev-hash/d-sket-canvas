import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * BE-AUTH-AVATAR-001: avatar 컬럼 VARCHAR(500) → TEXT
 *
 * 원인: Google OAuth 로그인 시 반환되는 avatar URL (lh3.googleusercontent.com)이
 *       500자를 초과 → PostgreSQL error 22001 (value too long for character varying)
 *       → INSERT 실패 → 500 Internal Server Error
 *
 * 수정: TEXT 타입으로 변경 (길이 제한 없음)
 */
export class AlterUserAvatarToText1741680000000 implements MigrationInterface {
  name = 'AlterUserAvatarToText1741680000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "avatar" TYPE TEXT`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 기존 데이터가 500자를 초과하는 경우 잘릴 수 있음
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "avatar" TYPE VARCHAR(500) USING LEFT("avatar", 500)`,
    );
  }
}
