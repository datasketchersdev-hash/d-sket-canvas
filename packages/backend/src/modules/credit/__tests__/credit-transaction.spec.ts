import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { CreditService } from '../credit.service';
import { User } from '../../../entities/user.entity';
import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { TransactionType, UsagePeriod } from '../dto';
import { CreditEventType } from '../../../common/events';

/**
 * Credit Transaction DB 영속화 테스트 (#124)
 *
 * CreditService의 트랜잭션 기록/조회/필터/이벤트 발행을 검증합니다.
 */
describe('CreditService — Transaction Persistence (#124)', () => {
  let service: CreditService;
  let eventEmitter: { emit: jest.Mock; emitAsync: jest.Mock };

  const mockUser = (credits = 500): Partial<User> => ({
    id: 'user-tx-1',
    email: 'tx-test@example.com',
    name: 'TX User',
    credits,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const mockUserQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const mockUserRepo = {
    findOne: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: jest.fn(() => mockUserQb),
  };

  const mockQb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    getMany: jest.fn().mockResolvedValue([]),
  };

  const mockTxRepo = {
    create: jest.fn((data: any) => ({ id: 'tx-id', ...data })),
    save: jest.fn(async (entity: any) => entity),
    createQueryBuilder: jest.fn(() => mockQb),
  };

  /** Factory: fresh chainable QB for User repo (atomic credit update) */
  const makeQbChain = () => ({
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  });

  /** Factory: fresh chainable QB for CreditTransaction repo */
  const makeTxQbChain = (items: any[] = [], count = 0) => ({
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([items, count]),
    getMany: jest.fn().mockResolvedValue(items),
  });

  beforeEach(async () => {
    eventEmitter = { emit: jest.fn(), emitAsync: jest.fn() };
    jest.clearAllMocks();
    mockTxRepo.create.mockImplementation((data: any) => ({ id: 'tx-id', ...data }));
    mockTxRepo.save.mockImplementation(async (entity: any) => entity);
    mockQb.getManyAndCount.mockResolvedValue([[], 0]);
    mockQb.getRawMany.mockResolvedValue([]);

    // Reset createQueryBuilder defaults
    mockUserRepo.createQueryBuilder.mockReturnValue(makeQbChain());
    mockTxRepo.createQueryBuilder.mockReturnValue(mockQb);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreditService,
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(CreditTransaction), useValue: mockTxRepo },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<CreditService>(CreditService);
    jest.clearAllMocks();

    // Re-apply defaults after clearAllMocks
    mockUserRepo.createQueryBuilder.mockReturnValue(makeQbChain());
    mockTxRepo.createQueryBuilder.mockReturnValue(mockQb);
    mockTxRepo.create.mockImplementation((data: any) => ({
      id: 'tx-1',
      createdAt: new Date(),
      ...data,
    }));
    mockTxRepo.save.mockImplementation(async (e: any) => e);
  });

  afterAll(() => {
    // onModuleDestroy is not implemented in CreditService
  });

  // ─── deductCredits 트랜잭션 기록 ────────────────────────────

  describe('deductCredits — 트랜잭션 기록', () => {
    it('차감 후 balanceAfter가 정확해야 한다', async () => {
      // deductCredits: 1st findOne (check insufficient) not called on success path
      // after atomic update, reads updated balance via findOne
      mockUserRepo.findOne.mockResolvedValue(mockUser(130)); // balance after deduction

      const tx = await service.deductCredits('user-tx-1', 70, 'AI flowchart');

      expect(tx.type).toBe(TransactionType.DEDUCTION);
      expect(tx.amount).toBe(-70);
      expect(tx.balanceAfter).toBe(130);
      expect(tx.reason).toBe('AI flowchart');
    });

    it('metadata가 트랜잭션에 저장되어야 한다', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser(90)); // balance after deduction of 10

      const tx = await service.deductCredits('user-tx-1', 10, 'AI gen', {
        diagramType: 'mindmap',
        tokensUsed: 1500,
      });

      expect(tx.metadata).toMatchObject({
        diagramType: 'mindmap',
        tokensUsed: 1500,
      });
    });

    it('잔액 부족 시 BadRequestException을 던져야 한다', async () => {
      // atomic update returns affected:0 → then findOne to distinguish not-found vs insufficient
      const failQb = makeQbChain();
      failQb.execute.mockResolvedValueOnce({ affected: 0 });
      mockUserRepo.createQueryBuilder.mockReturnValue(failQb);
      mockUserRepo.findOne.mockResolvedValue(mockUser(5)); // user exists but credits < amount

      await expect(service.deductCredits('user-tx-1', 10, 'over limit')).rejects.toThrow(
        'Insufficient credits',
      );
    });

    it('0 또는 음수 금액은 BadRequestException이어야 한다', async () => {
      await expect(service.deductCredits('user-tx-1', 0, 'zero')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.deductCredits('user-tx-1', -5, 'neg')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ─── addCredits 트랜잭션 기록 ──────────────────────────────

  describe('addCredits — 트랜잭션 기록', () => {
    it('충전 후 balanceAfter가 정확해야 한다', async () => {
      // addCredits reads updated balance via findOne after atomic update
      mockUserRepo.findOne.mockResolvedValue(mockUser(300)); // 100 + 200

      const tx = await service.addCredits('user-tx-1', 200, 'Purchase', TransactionType.PURCHASE, {
        orderId: 'order-1',
      });

      expect(tx.type).toBe(TransactionType.PURCHASE);
      expect(tx.amount).toBe(200);
      expect(tx.balanceAfter).toBe(300);
      expect(tx.metadata?.orderId).toBe('order-1');
    });

    it('BONUS 타입으로 크레딧을 추가할 수 있어야 한다', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser(80)); // 50 + 30

      const tx = await service.addCredits('user-tx-1', 30, 'Referral bonus', TransactionType.BONUS);

      expect(tx.type).toBe(TransactionType.BONUS);
      expect(tx.balanceAfter).toBe(80);
    });
  });

  // ─── 이벤트 발행 ───────────────────────────────────────────

  describe('이벤트 발행', () => {
    it('차감 시 DEDUCTED 이벤트가 발행되어야 한다', async () => {
      // findOne returns updated balance after deduction (100 - 20 = 80)
      mockUserRepo.findOne.mockResolvedValue(mockUser(80));

      await service.deductCredits('user-tx-1', 20, 'gen');

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        CreditEventType.DEDUCTED,
        expect.objectContaining({
          payload: expect.objectContaining({
            userId: 'user-tx-1',
            amount: 20,
            balanceAfter: 80,
          }),
        }),
      );
    });

    it('충전 시 ADDED 이벤트가 발행되어야 한다', async () => {
      // findOne returns updated balance after addition (100 + 50 = 150)
      mockUserRepo.findOne.mockResolvedValue(mockUser(150));

      await service.addCredits('user-tx-1', 50, 'bonus');

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        CreditEventType.ADDED,
        expect.objectContaining({
          payload: expect.objectContaining({
            userId: 'user-tx-1',
            amount: 50,
            balanceAfter: 150,
          }),
        }),
      );
    });

    it('잔액이 임계값 미만이면 LOW_BALANCE 이벤트가 발행되어야 한다', async () => {
      // findOne returns updated balance after deduction (15 - 10 = 5)
      mockUserRepo.findOne.mockResolvedValue(mockUser(5));

      await service.deductCredits('user-tx-1', 10, 'gen');

      // balance = 5 < threshold 10
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        CreditEventType.LOW_BALANCE,
        expect.objectContaining({
          payload: expect.objectContaining({
            userId: 'user-tx-1',
            balanceAfter: 5,
          }),
        }),
      );
    });
  });

  // ─── 트랜잭션 조회 & 필터 ─────────────────────────────────

  describe('getTransactions — 조회 & 필터', () => {
    const mockTxDeduct1 = {
      id: 'tx-1',
      userId: 'user-tx-1',
      type: TransactionType.DEDUCTION,
      amount: -10,
      balanceAfter: 990,
      reason: 'Deduct 1',
      metadata: { diagramType: 'flowchart' },
      createdAt: new Date(),
    };
    const mockTxDeduct2 = {
      id: 'tx-2',
      userId: 'user-tx-1',
      type: TransactionType.DEDUCTION,
      amount: -20,
      balanceAfter: 970,
      reason: 'Deduct 2',
      metadata: { diagramType: 'mindmap' },
      createdAt: new Date(),
    };
    const mockTxBonus = {
      id: 'tx-3',
      userId: 'user-tx-1',
      type: TransactionType.BONUS,
      amount: 50,
      balanceAfter: 1020,
      reason: 'Bonus',
      metadata: null,
      createdAt: new Date(),
    };

    it('전체 트랜잭션을 페이지네이션으로 조회해야 한다', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[mockTxDeduct1, mockTxDeduct2, mockTxBonus], 3]);

      const result = await service.getTransactions('user-tx-1', { page: 1, limit: 10 });

      expect(result.items.length).toBe(3);
      expect(result.total).toBe(3);
      expect(result.page).toBe(1);
      expect(result.totalPages).toBe(1);
    });

    it('타입별 필터가 동작해야 한다', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[mockTxDeduct1, mockTxDeduct2], 2]);

      const result = await service.getTransactions('user-tx-1', {
        page: 1,
        limit: 10,
        type: TransactionType.DEDUCTION,
      });

      expect(result.items.length).toBe(2);
      expect(result.items.every(t => t.type === TransactionType.DEDUCTION)).toBe(true);
    });

    it('BONUS 타입 필터가 동작해야 한다', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[mockTxBonus], 1]);

      const result = await service.getTransactions('user-tx-1', {
        page: 1,
        limit: 10,
        type: TransactionType.BONUS,
      });

      expect(result.items.length).toBe(1);
      expect(result.items[0].type).toBe(TransactionType.BONUS);
    });

    it('빈 사용자는 빈 결과를 반환해야 한다', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      const result = await service.getTransactions('nonexistent', { page: 1, limit: 10 });

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  // ─── 사용 통계 ─────────────────────────────────────────────

  describe('getUsageStats — 사용 통계', () => {
    it('다이어그램 타입별 사용량을 집계해야 한다', async () => {
      const txData = [
        { id: 'tx-1', amount: -10, metadata: { diagramType: 'flowchart' }, createdAt: new Date() },
        { id: 'tx-2', amount: -15, metadata: { diagramType: 'flowchart' }, createdAt: new Date() },
        { id: 'tx-3', amount: -20, metadata: { diagramType: 'mindmap' }, createdAt: new Date() },
      ];
      mockTxRepo.createQueryBuilder.mockReturnValue(makeTxQbChain(txData, txData.length));

      const stats = await service.getUsageStats('user-tx-1', UsagePeriod.MONTH);

      expect(stats.totalCreditsUsed).toBe(45);
      expect(stats.totalGenerations).toBe(3);

      const flowchartUsage = stats.byDiagramType.find(d => d.diagramType === 'flowchart');
      expect(flowchartUsage?.count).toBe(2);
      expect(flowchartUsage?.creditsUsed).toBe(25);

      const mindmapUsage = stats.byDiagramType.find(d => d.diagramType === 'mindmap');
      expect(mindmapUsage?.count).toBe(1);
      expect(mindmapUsage?.creditsUsed).toBe(20);
    });

    it('일별 사용량을 집계해야 한다', async () => {
      const txData = [
        { id: 'tx-1', amount: -10, metadata: { diagramType: 'flowchart' }, createdAt: new Date() },
      ];
      mockTxRepo.createQueryBuilder.mockReturnValue(makeTxQbChain(txData, txData.length));

      const stats = await service.getUsageStats('user-tx-1', UsagePeriod.DAY);

      expect(stats.dailyUsage.length).toBeGreaterThanOrEqual(1);
      expect(stats.dailyUsage[0].creditsUsed).toBe(10);
      expect(stats.dailyUsage[0].generationCount).toBe(1);
    });
  });

  // ─── grantBonusCredits / processPurchase / processRefund ───

  describe('편의 메서드', () => {
    it('grantBonusCredits는 BONUS 타입이어야 한다', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser(125)); // 100 + 25

      const tx = await service.grantBonusCredits('user-tx-1', 25, 'Welcome');

      expect(tx.type).toBe(TransactionType.BONUS);
      expect(tx.amount).toBe(25);
    });

    it('processPurchase는 PURCHASE 타입 + orderId 메타데이터여야 한다', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser(600)); // 100 + 500

      const tx = await service.processPurchase('user-tx-1', 500, 'order-abc');

      expect(tx.type).toBe(TransactionType.PURCHASE);
      expect(tx.metadata?.orderId).toBe('order-abc');
    });

    it('processRefund는 REFUND 타입 + originalTransactionId 메타데이터여야 한다', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser(130)); // 100 + 30

      const tx = await service.processRefund('user-tx-1', 30, 'orig-tx', 'Failed gen');

      expect(tx.type).toBe(TransactionType.REFUND);
      expect(tx.metadata?.originalTransactionId).toBe('orig-tx');
    });
  });

  // ─── 연속 트랜잭션 balanceAfter 정합성 ─────────────────────

  describe('연속 트랜잭션 balanceAfter 정합성', () => {
    it('여러 차감/충전 후 balanceAfter가 순차적으로 정확해야 한다', async () => {
      // Each deductCredits/addCredits reads updated balance via findOne after atomic update
      // findOne must return the post-operation balance each time
      mockUserRepo.findOne.mockResolvedValueOnce(mockUser(400)); // after deduct 100 from 500

      mockUserRepo.findOne.mockResolvedValue(mockUser(400)); // 500 - 100
      const tx1 = await service.deductCredits('user-tx-1', 100, 'gen1');
      expect(tx1.balanceAfter).toBe(400);

      mockUserRepo.findOne.mockResolvedValueOnce(mockUser(350)); // after deduct 50 from 400
      const tx2 = await service.deductCredits('user-tx-1', 50, 'gen2');
      expect(tx2.balanceAfter).toBe(350);

      mockUserRepo.findOne.mockResolvedValueOnce(mockUser(550)); // after add 200 to 350
      const tx3 = await service.addCredits('user-tx-1', 200, 'purchase', TransactionType.PURCHASE);
      expect(tx3.balanceAfter).toBe(550);
    });
  });
});
