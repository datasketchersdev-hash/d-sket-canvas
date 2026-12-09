import { ConfigService } from '@nestjs/config';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';

describe('Public subscription policy', () => {
  const plans = [{ id: 'free-plan', type: 'free' }];
  const service = {
    getPlans: jest.fn().mockResolvedValue(plans),
  } as unknown as SubscriptionService;

  it('reports the effective minutes and checkout policy when beta access is active', async () => {
    const config = new ConfigService({ BETA_ACCESS_ENABLED: 'true', PAYMENTS_ENABLED: 'false' });

    await expect(new SubscriptionController(service, config).getPlans()).resolves.toEqual({
      plans,
      paymentsEnabled: false,
      betaAccess: { standardMinutes: 60, couponMinutes: 600, validityDays: 30 },
    });
  });

  it('does not advertise an entitlement when only the standalone survey is active', async () => {
    const config = new ConfigService({
      BETA_SURVEY_ENABLED: 'true',
      BETA_ACCESS_ENABLED: 'false',
      PAYMENTS_ENABLED: true,
    });

    await expect(new SubscriptionController(service, config).getPlans()).resolves.toEqual({
      plans,
      paymentsEnabled: true,
      betaAccess: null,
    });
  });
});
