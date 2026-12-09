import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCreditTransactionReferenceType1778200000000 implements MigrationInterface {
  name = 'AddCreditTransactionReferenceType1778200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "credit_transactions"
      ADD COLUMN IF NOT EXISTS "referenceType" varchar(100)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "credit_transactions"
      DROP COLUMN IF EXISTS "referenceType"
    `);
  }
}
