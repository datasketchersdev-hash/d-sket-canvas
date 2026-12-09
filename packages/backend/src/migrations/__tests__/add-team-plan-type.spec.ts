import { AddTeamPlanType1775800000000 } from '../1775800000000-AddTeamPlanType';

describe('AddTeamPlanType1775800000000', () => {
  it('uses the plan_type_enum created by the subscription/payment migration', async () => {
    const queryRunner = {
      query: jest.fn().mockResolvedValue(undefined),
    };

    await new AddTeamPlanType1775800000000().up(queryRunner as never);

    expect(String(queryRunner.query.mock.calls[0][0])).toContain('ALTER TYPE "plan_type_enum"');
  });

  it('runs outside a TypeORM transaction so the new enum value can be used immediately', () => {
    expect(new AddTeamPlanType1775800000000().transaction).toBe(false);
  });
});
