import { EventEmitter2 } from '@nestjs/event-emitter';
import { Repository } from 'typeorm';
import { Subscription, SubscriptionPlan, SubscriptionStatus, PlanType } from '../../entities';
import { SubscriptionService } from './subscription.service';

describe('SubscriptionService dunning grace period', () => {
  it('includes auto-renewing PAST_DUE subscriptions once the 3-day grace period ends', async () => {
    const subscriptionRepository = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Repository<Subscription>>;
    const planRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'plan-free',
        type: PlanType.FREE,
      }),
    } as unknown as jest.Mocked<Repository<SubscriptionPlan>>;
    const service = new SubscriptionService(
      subscriptionRepository,
      planRepository,
      { emit: jest.fn() } as unknown as EventEmitter2,
      {} as never,
    );

    await service.processExpiredSubscriptions();

    expect(subscriptionRepository.find).toHaveBeenCalledWith({
      where: expect.arrayContaining([
        expect.objectContaining({
          status: SubscriptionStatus.PAST_DUE,
          autoRenew: true,
          currentPeriodEnd: expect.any(Object),
        }),
      ]),
    });
  });
});
