import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #925: Add 'team' to PlanType enum and seed Team plan
 */
export class AddTeamPlanType1775800000000 implements MigrationInterface {
  name = 'AddTeamPlanType1775800000000';
  transaction = false;

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add 'team' value to the existing PlanType enum
    await queryRunner.query(`ALTER TYPE "plan_type_enum" ADD VALUE IF NOT EXISTS 'team' AFTER 'pro'`);

    // Seed Team plan
    await queryRunner.query(`
      INSERT INTO "subscription_plans" (
        "id", "type", "name", "description",
        "monthlyPriceKrw", "yearlyPriceKrw", "monthlyCredits",
        "features", "isActive", "displayOrder"
      ) VALUES (
        gen_random_uuid(), 'team', 'Team',
        'For growing teams that collaborate daily',
        49900, 499000, 1000,
        '${JSON.stringify({
          monthlyCredits: 1000,
          maxTeamMembers: 20,
          maxWorkspaces: 20,
          maxCanvasesPerWorkspace: -1,
          maxStorageMb: 20000,
          aiPriority: 7,
          realtimeCollaboration: true,
          versionHistory: true,
          historyRetentionDays: 90,
          exportEnabled: true,
          apiAccess: true,
          customBranding: true,
          prioritySupport: true,
          ssoEnabled: false,
        })}',
        true, 3
      )
      ON CONFLICT DO NOTHING
    `);

    // Bump Enterprise displayOrder to 4
    await queryRunner.query(
      `UPDATE "subscription_plans" SET "displayOrder" = 4 WHERE "type" = 'enterprise'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "subscription_plans" WHERE "type" = 'team'`);
    await queryRunner.query(
      `UPDATE "subscription_plans" SET "displayOrder" = 3 WHERE "type" = 'enterprise'`,
    );
    // Note: PostgreSQL enum values cannot be removed without recreating the type
  }
}
