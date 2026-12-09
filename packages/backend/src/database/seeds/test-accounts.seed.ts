/**
 * Test Accounts Seed (TEST-SEED-001)
 *
 * 로컬 개발 환경용 테스트 계정 3종 생성
 * 멱등성 보장: 이미 존재하는 계정도 개발 기준 상태로 보정
 *
 * Accounts:
 *   test-free@local.dev  / Test1234! → Pro 플랜 + 개발용 충분한 크레딧
 *   test-pro@local.dev   / Test1234! → Pro 플랜
 *   test-admin@local.dev / Test1234! → Enterprise 플랜 (Admin)
 */

import { EntityManager, In } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { BaseSeed, SeedLogger, SeedOptions } from './base-seed';
import { User, AuthProvider } from '../../entities/user.entity';
import { Credit } from '../../entities/credit.entity';
import {
  Subscription,
  SubscriptionStatus,
  BillingInterval,
} from '../../entities/subscription.entity';
import { SubscriptionPlan, PlanType, DEFAULT_PLANS } from '../../entities/subscription-plan.entity';

/**
 * Test account configuration
 */
interface TestAccountConfig {
  email: string;
  name: string;
  password: string;
  planType: PlanType;
  credits: number;
}

const DEVELOPMENT_CREDITS = 1_000_000;

const TEST_ACCOUNTS: TestAccountConfig[] = [
  {
    email: 'test-free@local.dev',
    name: 'Local Developer',
    password: 'Test1234!',
    planType: PlanType.PRO,
    credits: DEVELOPMENT_CREDITS,
  },
  {
    email: 'test-pro@local.dev',
    name: 'Test Pro User',
    password: 'Test1234!',
    planType: PlanType.PRO,
    credits: DEVELOPMENT_CREDITS,
  },
  {
    email: 'test-admin@local.dev',
    name: 'Test Admin User',
    password: 'Test1234!',
    planType: PlanType.ENTERPRISE,
    credits: DEVELOPMENT_CREDITS,
  },
];

/**
 * Test Accounts Seed Class
 *
 * 멱등성 보장: 각 계정별로 존재 여부를 개별 확인하고 개발 기준 상태로 보정
 */
export class TestAccountsSeed extends BaseSeed {
  readonly name = 'TestAccountsSeed';
  readonly dependencies: string[] = [];

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    super(logger, options);
  }

  /**
   * 기존 계정도 플랜/크레딧을 개발 기준으로 보정해야 하므로 skip하지 않는다.
   */
  async shouldSkip(manager: EntityManager): Promise<boolean> {
    void manager;
    return false;
  }

  /**
   * 테스트 계정 생성
   */
  async run(manager: EntityManager): Promise<number> {
    // subscription_plans 테이블에서 플랜 조회 (필요한 플랜이 없으면 DEFAULT_PLANS로 자동 생성)
    let plans = await manager.find(SubscriptionPlan, {
      where: [
        { type: PlanType.FREE, isActive: true },
        { type: PlanType.PRO, isActive: true },
        { type: PlanType.ENTERPRISE, isActive: true },
      ],
    });

    const requiredPlanTypes = [PlanType.FREE, PlanType.PRO, PlanType.ENTERPRISE];
    const existingPlanTypes = new Set(plans.map(plan => plan.type));
    const missingPlanData = DEFAULT_PLANS.filter(plan => requiredPlanTypes.includes(plan.type))
      .filter(plan => !existingPlanTypes.has(plan.type));

    if (missingPlanData.length > 0) {
      this.logger.info('subscription_plans에 필요한 플랜이 없음 — DEFAULT_PLANS 자동 보정');
      for (const planData of DEFAULT_PLANS) {
        if (!missingPlanData.some(missing => missing.type === planData.type)) {
          continue;
        }
        const plan = manager.create(SubscriptionPlan, planData);
        await manager.save(plan);
      }
      plans = await manager.find(SubscriptionPlan, {
        where: [
          { type: PlanType.FREE, isActive: true },
          { type: PlanType.PRO, isActive: true },
          { type: PlanType.ENTERPRISE, isActive: true },
        ],
      });
    }

    const planMap = new Map<PlanType, SubscriptionPlan>(plans.map(p => [p.type, p]));

    const passwordHash = await bcrypt.hash('Test1234!', 12);
    let ensured = 0;

    for (const config of TEST_ACCOUNTS) {
      const plan = planMap.get(config.planType);
      if (!plan) {
        this.logger.warn(`  skip: ${config.email} — 플랜 없음 (${config.planType})`);
        continue;
      }

      const userDefaults = {
        name: config.name,
        passwordHash,
        credits: config.credits,
        emailVerified: true,
        provider: AuthProvider.LOCAL,
        preferences: {
          theme: 'system',
          language: 'ko',
          notifications: { email: true, push: true },
        },
        lastLoginAt: new Date(),
      } satisfies Partial<User>;

      let savedUser = await manager.findOne(User, { where: { email: config.email } });
      if (savedUser) {
        await manager.update(User, { id: savedUser.id }, userDefaults);
        savedUser = { ...savedUser, ...userDefaults };
      } else {
        savedUser = await manager.save(manager.create(User, {
          email: config.email,
          ...userDefaults,
        }));
      }

      const existingCredit = await manager.findOne(Credit, { where: { userId: savedUser.id } });
      if (existingCredit) {
        existingCredit.balance = config.credits;
        existingCredit.lifetimeEarned = Math.max(existingCredit.lifetimeEarned, config.credits);
        existingCredit.lastTopUpAt = new Date();
        await manager.save(existingCredit);
      } else {
        await manager.save(manager.create(Credit, {
          userId: savedUser.id,
          balance: config.credits,
          lifetimeEarned: config.credits,
          lifetimeSpent: 0,
          lastTopUpAt: new Date(),
        }));
      }

      // Subscription 생성: 개발 계정은 항상 단일 active subscription만 유지한다.
      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setFullYear(periodEnd.getFullYear() + 1); // 1년 유효

      const activeSubscriptions = await manager.find(Subscription, {
        where: {
          userId: savedUser.id,
          status: In([
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIALING,
            SubscriptionStatus.PAST_DUE,
          ]),
        },
        order: { createdAt: 'DESC' },
      });

      for (const activeSubscription of activeSubscriptions) {
        activeSubscription.status = SubscriptionStatus.CANCELED;
        activeSubscription.autoRenew = false;
        activeSubscription.canceledAt = now;
        activeSubscription.cancelAt = now;
        await manager.save(activeSubscription);
      }

      const subscriptionDefaults = {
        userId: savedUser.id,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        billingInterval: BillingInterval.YEARLY,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        autoRenew: true,
        canceledAt: null,
        cancelAt: null,
        cancellationReason: null,
        trialEnd: null,
        externalSubscriptionId: null,
        metadata: {
          notes: `TEST-SEED-001 로컬 개발용 계정 (${config.planType})`,
        },
      } satisfies Partial<Subscription>;

      await manager.save(manager.create(Subscription, subscriptionDefaults));

      this.logger.info(`  ensured: ${config.email} (${config.planType}, ${config.credits} credits)`);
      ensured++;
    }

    return ensured;
  }
}

export default TestAccountsSeed;

// ─────────────────────────────────────────────────────────────────────────────
// Standalone entrypoint — `pnpm seed:test` 또는 `ts-node` 직접 실행 시 동작
// ─────────────────────────────────────────────────────────────────────────────
if (require.main === module) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { DataSource } = require('typeorm');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { config } = require('dotenv');

  config(); // .env 로드

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST || 'localhost',
    port: parseInt(process.env.DATABASE_PORT || '5432', 10),
    username: process.env.DATABASE_USER || 'canvas',
    password: process.env.DATABASE_PASSWORD || '',
    database: process.env.DATABASE_NAME || 'canvas_dev',
    entities: [__dirname + '/../../entities/**/*.entity{.ts,.js}'],
    synchronize: false,
  });

  const logger = {
    info: (msg: string) => console.log(`\x1b[32m[INFO]\x1b[0m ${msg}`),
    warn: (msg: string) => console.warn(`\x1b[33m[WARN]\x1b[0m ${msg}`),
    error: (msg: string) => console.error(`\x1b[31m[ERROR]\x1b[0m ${msg}`),
    debug: (msg: string) => console.debug(`\x1b[36m[DEBUG]\x1b[0m ${msg}`),
  };

  (async () => {
    console.log('\n========================================');
    console.log('  🌱 Test Accounts Seed');
    console.log('========================================\n');

    try {
      await dataSource.initialize();
      logger.info('DB 연결 완료');

      const seed = new TestAccountsSeed(logger, {});
      const result = await seed.execute(dataSource);

      console.log('\n----------------------------------------');
      if (result.success) {
        if (result.recordsCreated === 0) {
          logger.info('변경 없음');
        } else {
          logger.info(`${result.recordsCreated}개 계정 보정 완료 (${result.duration}ms)`);
        }
        console.log('\n📋 로컬 테스트 계정:');
        console.log('  test-free@local.dev  / Test1234!  → Pro 플랜, 개발용 크레딧');
        console.log('  test-pro@local.dev   / Test1234!  → Pro 플랜, 개발용 크레딧');
        console.log('  test-admin@local.dev / Test1234!  → Enterprise (Admin), 개발용 크레딧\n');
      } else {
        logger.error(`실패: ${result.error}`);
        process.exit(1);
      }
    } catch (err) {
      logger.error(`치명적 오류: ${err}`);
      process.exit(1);
    } finally {
      if (dataSource.isInitialized) await dataSource.destroy();
    }
  })();
}
