import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #52: 전사본 풀텍스트 검색
 *
 * 1. meeting_transcripts에 search_vector tsvector 컬럼 추가
 * 2. GIN 인덱스 생성
 * 3. insert/update 트리거로 text → tsvector 자동 변환
 * 4. 기존 row 백필
 *
 * 한국어는 형태소 분석기가 없으므로 'simple' 설정 사용 (공백 분리)
 */
export class AddTranscriptSearchVector1743264000000 implements MigrationInterface {
  name = 'AddTranscriptSearchVector1743264000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. tsvector 컬럼 추가
    await queryRunner.query(`
      ALTER TABLE "meeting_transcripts"
      ADD COLUMN "search_vector" tsvector
    `);

    // 2. GIN 인덱스
    await queryRunner.query(`
      CREATE INDEX "IDX_meeting_transcripts_search_vector"
      ON "meeting_transcripts" USING GIN ("search_vector")
    `);

    // 3. 트리거 함수: text + speakerName → tsvector (simple config)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION meeting_transcripts_search_vector_update()
      RETURNS trigger AS $$
      BEGIN
        NEW."search_vector" :=
          setweight(to_tsvector('simple', COALESCE(NEW."speakerName", '')), 'B') ||
          setweight(to_tsvector('simple', COALESCE(NEW."text", '')), 'A');
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // 4. 트리거 바인딩
    await queryRunner.query(`
      CREATE TRIGGER "trg_meeting_transcripts_search_vector"
      BEFORE INSERT OR UPDATE OF "text", "speakerName"
      ON "meeting_transcripts"
      FOR EACH ROW
      EXECUTE FUNCTION meeting_transcripts_search_vector_update()
    `);

    // 5. 기존 데이터 백필
    await queryRunner.query(`
      UPDATE "meeting_transcripts"
      SET "search_vector" =
        setweight(to_tsvector('simple', COALESCE("speakerName", '')), 'B') ||
        setweight(to_tsvector('simple', COALESCE("text", '')), 'A')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_meeting_transcripts_search_vector" ON "meeting_transcripts"`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS meeting_transcripts_search_vector_update()`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_meeting_transcripts_search_vector"`);
    await queryRunner.query(
      `ALTER TABLE "meeting_transcripts" DROP COLUMN IF EXISTS "search_vector"`,
    );
  }
}
