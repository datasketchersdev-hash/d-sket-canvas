import { SubscriptionSchedulerService } from './subscription-scheduler.service';
import { SubscriptionScheduler } from './subscription.scheduler';
import type { RedisConfigService } from '../../common/config/redis.config';
import { SubscriptionStatus } from '../../entities';

describe('Subscription scheduler distributed locks', () => {
  const createRedis = (setResult: 'OK' | null = 'OK') => ({
    set: jest.fn().mockResolvedValue(setResult),
    eval: jest.fn().mockResolvedValue(1),
  });

  it('wraps renewal cron with Redis SET NX EX and releases by token', async () => {
    const redis = createRedis('OK');
    const subscriptionRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    const service = new SubscriptionSchedulerService(
      subscriptionRepository as never,
      {} as never,
      { renewSubscription: jest.fn(), processExpiredSubscriptions: jest.fn() } as never,
      { emit: jest.fn() } as never,
      { getClient: () => redis } as unknown as RedisConfigService,
    );

    await service.handleRenewals();

    expect(redis.set).toHaveBeenCalledWith(
      'subscription:cron:renewals',
      expect.any(String),
      'EX',
      3600,
      'NX',
    );
    expect(subscriptionRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: expect.any(Object),
          autoRenew: true,
          currentPeriodEnd: expect.any(Object),
        }),
        relations: ['plan'],
      }),
    );
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call("del", KEYS[1])'),
      1,
      'subscription:cron:renewals',
      expect.any(String),
    );
  });

  it('skips renewal cron when another pod owns the lock', async () => {
    const redis = createRedis(null);
    const subscriptionRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    const service = new SubscriptionSchedulerService(
      subscriptionRepository as never,
      {} as never,
      { renewSubscription: jest.fn(), processExpiredSubscriptions: jest.fn() } as never,
      { emit: jest.fn() } as never,
      { getClient: () => redis } as unknown as RedisConfigService,
    );

    await service.handleRenewals();

    expect(subscriptionRepository.find).not.toHaveBeenCalled();
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it('wraps legacy monthly credit grant cron with a distributed lock', async () => {
    const redis = createRedis('OK');
    const subscriptionService = {
      getActiveSubscriptionsForCreditGrant: jest.fn().mockResolvedValue([
        {
          userId: 'user-1',
          subscriptionId: 'sub-1',
          monthlyCredits: 100,
          planType: 'pro',
          status: SubscriptionStatus.ACTIVE,
        },
      ]),
      processExpiredTrials: jest.fn(),
      processExpiredSubscriptions: jest.fn(),
    };
    const creditService = {
      getTransactions: jest.fn().mockResolvedValue({ total: 0 }),
      addCredits: jest.fn().mockResolvedValue(undefined),
    };
    const scheduler = new SubscriptionScheduler(
      subscriptionService as never,
      creditService as never,
      { getClient: () => redis } as unknown as RedisConfigService,
    );

    await scheduler.handleMonthlyCreditGrant();

    expect(redis.set).toHaveBeenCalledWith(
      'subscription:cron:monthly-credit-grant',
      expect.any(String),
      'EX',
      7200,
      'NX',
    );
    expect(creditService.addCredits).toHaveBeenCalledTimes(1);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call("del", KEYS[1])'),
      1,
      'subscription:cron:monthly-credit-grant',
      expect.any(String),
    );
  });
});
