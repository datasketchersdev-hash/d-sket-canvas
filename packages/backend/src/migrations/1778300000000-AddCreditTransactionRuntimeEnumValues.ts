import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the credit transaction values used by the runtime services.
 *
 * The original credit migration created transaction_type_enum with the lower-level
 * database values, while the API services insert DTO-facing values such as
 * "addition" and "deduction".
 */
export class AddCreditTransactionRuntimeEnumValues1778300000000 implements MigrationInterface {
  name = 'AddCreditTransactionRuntimeEnumValues1778300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TYPE "transaction_type_enum" ADD VALUE IF NOT EXISTS 'deduction'
    `);
    await queryRunner.query(`
      ALTER TYPE "transaction_type_enum" ADD VALUE IF NOT EXISTS 'addition'
    `);
    await queryRunner.query(`
      ALTER TYPE "transaction_type_enum" ADD VALUE IF NOT EXISTS 'subscription'
    `);
    await queryRunner.query(`
      ALTER TYPE "transaction_type_enum" ADD VALUE IF NOT EXISTS 'expired'
    `);
  }

  public async down(): Promise<void> {
    // PostgreSQL enum values cannot be removed safely without recreating the type.
  }
}
