import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';

import { CreditService } from '../credit.service';
import { User } from '../../../entities/user.entity';
import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { TransactionType, TransactionSortOrder, UsagePeriod } from '../dto';
import { EventEmitter2 } from '@nestjs/event-emitter';

describe('CreditService', () => {
  let service: CreditService;

  const mockUser: Partial<User> = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
    credits: 100,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  // Chainable query builder mock
  const mockQb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    execute: jest.fn(),
    getMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  };

  const mockUserRepository = {
    findOne: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(mockQb),
  };

  const mockTxRepository = {
    create: jest.fn().mockImplementation(data => ({ id: 'tx-1', createdAt: new Date(), ...data })),
    save: jest.fn().mockImplementation(entity => Promise.resolve(entity)),
    createQueryBuilder: jest.fn().mockReturnValue(mockQb),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreditService,
        {
          provide: getRepositoryToken(User),
          useValue: mockUserRepository,
        },
        {
          provide: getRepositoryToken(CreditTransaction),
          useValue: mockTxRepository,
        },
        {
          provide: EventEmitter2,
          useValue: { emit: jest.fn(), emitAsync: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<CreditService>(CreditService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getBalance', () => {
    it('should return user credit balance', async () => {
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.getBalance('user-123');

      expect(result).toBe(100);
      expect(mockUserRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: ['id', 'credits'],
      });
    });

    it('should throw BadRequestException when user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.getBalance('nonexistent')).rejects.toThrow(BadRequestException);
    });
  });

  describe('hasEnoughCredits', () => {
    it('should return true when user has enough credits', async () => {
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.hasEnoughCredits('user-123', 50);

      expect(result).toBe(true);
    });

    it('should return false when user does not have enough credits', async () => {
      mockUserRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.hasEnoughCredits('user-123', 150);

      expect(result).toBe(false);
    });
  });

  describe('deductCredits', () => {
    it('should atomically deduct credits and persist transaction', async () => {
      mockQb.execute.mockResolvedValue({ affected: 1 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 70 });

      const result = await service.deductCredits('user-123', 30, 'AI generation', {
        diagramType: 'flowchart',
      });

      expect(result.type).toBe(TransactionType.DEDUCTION);
      expect(result.amount).toBe(-30);
      expect(result.balanceAfter).toBe(70);
      expect(mockTxRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          type: TransactionType.DEDUCTION,
          amount: -30,
          balanceAfter: 70,
          reason: 'AI generation',
        }),
      );
      expect(mockTxRepository.save).toHaveBeenCalled();
    });

    it('should throw BadRequestException for zero amount', async () => {
      await expect(service.deductCredits('user-123', 0, 'test')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for negative amount', async () => {
      await expect(service.deductCredits('user-123', -10, 'test')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when insufficient credits (atomic WHERE fails)', async () => {
      mockQb.execute.mockResolvedValue({ affected: 0 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 5 });

      await expect(service.deductCredits('user-123', 200, 'test')).rejects.toThrow(
        'Insufficient credits',
      );
    });

    it('should throw BadRequestException when user not found (atomic WHERE fails)', async () => {
      mockQb.execute.mockResolvedValue({ affected: 0 });
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.deductCredits('nonexistent', 10, 'test')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('addCredits', () => {
    it('should atomically add credits and persist transaction', async () => {
      mockQb.execute.mockResolvedValue({ affected: 1 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 150 });

      const result = await service.addCredits(
        'user-123',
        50,
        'Bonus credits',
        TransactionType.BONUS,
      );

      expect(result.type).toBe(TransactionType.BONUS);
      expect(result.amount).toBe(50);
      expect(result.balanceAfter).toBe(150);
      expect(mockTxRepository.save).toHaveBeenCalled();
    });

    it('should throw BadRequestException for zero amount', async () => {
      await expect(service.addCredits('user-123', 0, 'test')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when user not found', async () => {
      mockQb.execute.mockResolvedValue({ affected: 0 });

      await expect(service.addCredits('nonexistent', 10, 'test')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getTransactions', () => {
    it('should return paginated transaction history from DB', async () => {
      const mockTx = {
        id: 'tx-1',
        userId: 'user-123',
        type: TransactionType.DEDUCTION,
        amount: -10,
        balanceAfter: 90,
        reason: 'Test',
        metadata: null,
        referenceId: null,
        referenceType: null,
        createdAt: new Date(),
      };
      mockQb.getManyAndCount.mockResolvedValue([[mockTx], 1]);

      const result = await service.getTransactions('user-123', {
        page: 1,
        limit: 10,
      });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
    });

    it('should apply type filter', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.getTransactions('user-123', {
        page: 1,
        limit: 10,
        type: TransactionType.DEDUCTION,
      });

      expect(mockQb.andWhere).toHaveBeenCalledWith('tx.type = :type', {
        type: TransactionType.DEDUCTION,
      });
    });

    it('should apply date range filters', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.getTransactions('user-123', {
        page: 1,
        limit: 10,
        startDate: '2024-01-01T00:00:00.000Z',
        endDate: '2024-01-31T23:59:59.999Z',
      });

      expect(mockQb.andWhere).toHaveBeenCalledWith(
        'tx.createdAt >= :startDate',
        expect.any(Object),
      );
      expect(mockQb.andWhere).toHaveBeenCalledWith('tx.createdAt <= :endDate', expect.any(Object));
    });

    it('should apply sort order', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.getTransactions('user-123', {
        page: 1,
        limit: 10,
        sortOrder: TransactionSortOrder.ASC,
      });

      expect(mockQb.orderBy).toHaveBeenCalledWith('tx.createdAt', 'ASC');
    });
  });

  describe('getUsageStats', () => {
    it('should return usage statistics from DB', async () => {
      mockQb.getMany.mockResolvedValue([
        { amount: -10, metadata: { diagramType: 'flowchart' }, createdAt: new Date() },
      ]);

      const result = await service.getUsageStats('user-123', UsagePeriod.MONTH);

      expect(result).toHaveProperty('totalCreditsUsed');
      expect(result).toHaveProperty('totalGenerations');
      expect(result).toHaveProperty('byDiagramType');
      expect(result).toHaveProperty('dailyUsage');
      expect(result.totalCreditsUsed).toBe(10);
      expect(result.totalGenerations).toBe(1);
    });
  });

  describe('getTierInfo', () => {
    it('should return tier information', async () => {
      mockQb.getMany.mockResolvedValue([]);

      const result = await service.getTierInfo('user-123');

      expect(result).toHaveProperty('name');
      expect(result).toHaveProperty('monthlyLimit');
      expect(result).toHaveProperty('usedThisMonth');
      expect(result).toHaveProperty('remainingThisMonth');
      expect(result).toHaveProperty('lowBalanceThreshold');
    });
  });

  describe('grantBonusCredits', () => {
    it('should grant bonus credits with correct transaction type', async () => {
      mockQb.execute.mockResolvedValue({ affected: 1 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 125 });

      const result = await service.grantBonusCredits('user-123', 25, 'Welcome bonus');

      expect(result.type).toBe(TransactionType.BONUS);
      expect(result.amount).toBe(25);
      expect(result.reason).toBe('Welcome bonus');
    });
  });

  describe('processPurchase', () => {
    it('should process credit purchase with order reference', async () => {
      mockQb.execute.mockResolvedValue({ affected: 1 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 200 });

      const result = await service.processPurchase('user-123', 100, 'order-456');

      expect(result.type).toBe(TransactionType.PURCHASE);
      expect(result.amount).toBe(100);
      expect(result.metadata?.orderId).toBe('order-456');
    });
  });

  describe('processRefund', () => {
    it('should process refund with original transaction reference', async () => {
      mockQb.execute.mockResolvedValue({ affected: 1 });
      mockUserRepository.findOne.mockResolvedValue({ ...mockUser, credits: 150 });

      const result = await service.processRefund(
        'user-123',
        50,
        'original-tx-123',
        'Generation failed',
      );

      expect(result.type).toBe(TransactionType.REFUND);
      expect(result.amount).toBe(50);
      expect(result.metadata?.originalTransactionId).toBe('original-tx-123');
    });
  });
});
