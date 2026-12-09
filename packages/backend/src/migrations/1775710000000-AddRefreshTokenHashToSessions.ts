import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #936 [BUG-002] 서버 재시작 시 로그인 세션 유지
 *
 * sessions 테이블에 refresh_token_hash 컬럼 추가.
 * Redis 재시작/장애 시 DB에서 refresh token hash를 fallback 조회하여
 * 사용자 로그아웃 없이 토큰 갱신을 지속할 수 있도록 한다.
 *
 * 저장되는 값: bcrypt hash (평문 JWT refresh token 절대 저장 금지)
 */
export class AddRefreshTokenHashToSessions1775710000000 implements MigrationInterface {
  name = 'AddRefreshTokenHashToSessions1775710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sessions"
      ADD COLUMN IF NOT EXISTS "refresh_token_hash" TEXT
    `);

    // Index for fast userId + expiry lookup during DB fallback
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_sessions_user_refresh"
      ON "sessions" ("userId", "expiresAt")
      WHERE "refresh_token_hash" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_sessions_user_refresh"
    `);
    await queryRunner.query(`
      ALTER TABLE "sessions"
      DROP COLUMN IF EXISTS "refresh_token_hash"
    `);
  }
}
