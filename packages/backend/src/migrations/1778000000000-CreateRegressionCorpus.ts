import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRegressionCorpus1778000000000 implements MigrationInterface {
  name = 'CreateRegressionCorpus1778000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS regression_corpus (
        id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
        "fixtureId"        VARCHAR(255),
        transcript         TEXT,
        "generatedGraphIR" JSONB,
        "userLabel"        VARCHAR(20)   NOT NULL CHECK ("userLabel" IN ('awkward', 'wrong', 'good')),
        "expectedGraphIR"  JSONB,
        reason             TEXT,
        "gitSha"           VARCHAR(100),
        "modelVersion"     VARCHAR(100),
        "promptVersion"    VARCHAR(100),
        seed               VARCHAR(255),
        source             VARCHAR(50)   NOT NULL DEFAULT 'dev-drawer',
        prompt             TEXT,
        mode               VARCHAR(50),
        "createdAt"        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_rc_fixture_id ON regression_corpus ("fixtureId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_rc_user_label ON regression_corpus ("userLabel")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_rc_source ON regression_corpus (source)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS regression_corpus`);
  }
}
