import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';

import { ReconciliationService } from './reconciliation.service';
import { Payment } from '../../entities/payment.entity';
import { PaymentStatus, PaymentType } from '../../entities/payment.entity';
import { User } from '../../entities/user.entity';
import { Credit } from '../../entities/credit.entity';
import { CreditTransaction, CreditTransactionType } from '../../entities/credit-transaction.entity';
import { ReconciliationQueryDto } from './dto/reconciliation-query.dto';
import { AdjustCreditDto } from './dto/adjust-credit.dto';

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────
const mockUserId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const mockAdminEmail = 'admin@d-sket.dev';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay-001',
    userId: mockUserId,
    subscriptionId: null,
    type: PaymentType.CREDIT_PURCHASE,
    status: PaymentStatus.COMPLETED,
    method: null,
    amount: 9900,
    currency: 'KRW',
    refundedAmount: 0,
    description: 'Credit purchase: 100 credits',
    externalOrderId: 'order-001',
    externalPaymentId: 'pay-key-001',
    gateway: 'tosspayments',
    metadata: { creditsPurchased: 100 },
    ipAddress: null,
    userAgent: null,
    completedAt: new Date('2024-03-01'),
    failedAt: null,
    refundedAt: null,
    createdAt: new Date('2024-03-01'),
    updatedAt: new Date('2024-03-01'),
    ...overrides,
  } as Payment;
}

function makeUser(overrides: Partial<User> = {}): Partial<User> {
  return { id: mockUserId, email: mockAdminEmail, ...overrides };
}

function makeCredit(overrides: Partial<Credit> = {}): Partial<Credit> {
  return { userId: mockUserId, balance: 100, ...overrides };
}

function makeCreditTx(overrides: Partial<CreditTransaction> = {}): Partial<CreditTransaction> {
  return {
    id: 'tx-001',
    userId: mockUserId,
    type: CreditTransactionType.PURCHASE,
    amount: 100,
    balanceAfter: 100,
    reason: 'Credit purchase',
    metadata: null,
    referenceId: null,
    referenceType: null,
    createdAt: new Date('2024-03-01'),
    ...overrides,
  };
}

// ──────────────────────────────────────────────
// Test suite
// ──────────────────────────────────────────────
describe('ReconciliationService', () => {
  let service: ReconciliationService;
  let paymentRepository: jest.Mocked<
    Pick<Repository<Payment>, 'createQueryBuilder' | 'find' | 'findOne'>
  >;
  let userRepository: jest.Mocked<Pick<Repository<User>, 'find' | 'findOne'>>;
  let creditRepository: jest.Mocked<Pick<Repository<Credit>, 'find' | 'findOne' | 'update'>>;
  let txRepository: jest.Mocked<Pick<Repository<CreditTransaction>, 'find' | 'save'>>;
  let dataSource: { transaction: jest.Mock };

  // QueryBuilder mock factory
  function makeQb(resolveWith: unknown) {
    const qb: Record<string, jest.Mock> = {};
    ['where', 'andWhere', 'select', 'addSelect', 'setLock', 'orderBy'].forEach(m => {
      qb[m] = jest.fn().mockReturnThis();
    });
    qb['getMany'] = jest.fn().mockResolvedValue(resolveWith);
    qb['getOne'] = jest.fn().mockResolvedValue(resolveWith);
    return qb;
  }

  beforeEach(async () => {
    const mockPaymentRepo = {
      createQueryBuilder: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
    };

    const mockUserRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
    };

    const mockCreditRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
    };

    const mockTxRepo = {
      find: jest.fn(),
      save: jest.fn(),
    };

    // DataSource.transaction() 콜백을 즉시 실행하는 mock
    const mockDataSource = {
      transaction: jest.fn().mockImplementation(async (cb: (manager: any) => Promise<unknown>) => {
        const manager = {
          getRepository: jest.fn().mockImplementation((entity: unknown) => {
            if (entity === Credit) {
              return {
                createQueryBuilder: jest.fn().mockReturnValue(makeQb(null)),
                update: jest.fn().mockResolvedValue({ affected: 1 }),
              };
            }
            if (entity === CreditTransaction) {
              return {
                create: jest.fn().mockImplementation((d: Partial<CreditTransaction>) => d),
                save: jest.fn().mockImplementation(async (d: Partial<CreditTransaction>) => ({
                  ...d,
                  id: 'new-tx-id',
                })),
              };
            }
            return {};
          }),
        };
        return cb(manager);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReconciliationService,
        { provide: getRepositoryToken(Payment), useValue: mockPaymentRepo },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(Credit), useValue: mockCreditRepo },
        { provide: getRepositoryToken(CreditTransaction), useValue: mockTxRepo },
        { provide: getDataSourceToken(), useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ReconciliationService>(ReconciliationService);
    paymentRepository = mockPaymentRepo as unknown as typeof paymentRepository;
    userRepository = mockUserRepo as unknown as typeof userRepository;
    creditRepository = mockCreditRepo as unknown as typeof creditRepository;
    txRepository = mockTxRepo as unknown as typeof txRepository;
    dataSource = mockDataSource;
  });

  // ──────────────────────────────
  // getReconciliationReport
  // ──────────────────────────────
  describe('getReconciliationReport', () => {
    const query: ReconciliationQueryDto = {
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    };

    it('불일치 없을 때 discrepancyCount=0 반환', async () => {
      const payment = makePayment();
      const qb = makeQb([payment]);
      (paymentRepository.createQueryBuilder as jest.Mock).mockReturnValue(qb);

      (creditRepository.find as jest.Mock).mockResolvedValue([makeCredit({ balance: 100 })]);
      (userRepository.find as jest.Mock).mockResolvedValue([makeUser()]);

      const report = await service.getReconciliationReport(query);

      expect(report.summary.totalPayments).toBe(1);
      expect(report.summary.totalCreditGranted).toBe(100);
      expect(report.summary.discrepancyCount).toBe(0);
      expect(report.discrepancies).toHaveLength(0);
    });

    it('실제 잔액이 예상보다 낮으면 discrepancy 항목 생성', async () => {
      const payment = makePayment({ metadata: { creditsPurchased: 200 } });
      const qb = makeQb([payment]);
      (paymentRepository.createQueryBuilder as jest.Mock).mockReturnValue(qb);

      // 실제 잔액은 100, 예상은 200 → diff = -100
      (creditRepository.find as jest.Mock).mockResolvedValue([makeCredit({ balance: 100 })]);
      (userRepository.find as jest.Mock).mockResolvedValue([makeUser()]);

      const report = await service.getReconciliationReport(query);

      expect(report.summary.discrepancyCount).toBe(1);
      const d = report.discrepancies[0];
      expect(d.userId).toBe(mockUserId);
      expect(d.expectedCredits).toBe(200);
      expect(d.actualCredits).toBe(100);
      expect(d.diff).toBe(-100);
    });

    it('결제가 없으면 빈 결과 반환', async () => {
      const qb = makeQb([]);
      (paymentRepository.createQueryBuilder as jest.Mock).mockReturnValue(qb);

      const report = await service.getReconciliationReport(query);

      expect(report.summary.totalPayments).toBe(0);
      expect(report.summary.discrepancyCount).toBe(0);
    });
  });

  // ──────────────────────────────
  // getUserReconciliationDetail
  // ──────────────────────────────
  describe('getUserReconciliationDetail', () => {
    it('유저 상세 내역을 올바르게 반환', async () => {
      (userRepository.findOne as jest.Mock).mockResolvedValue(makeUser());
      (creditRepository.findOne as jest.Mock).mockResolvedValue(makeCredit());
      (paymentRepository.find as jest.Mock).mockResolvedValue([makePayment()]);
      (txRepository.find as jest.Mock).mockResolvedValue([makeCreditTx()]);

      const detail = await service.getUserReconciliationDetail(mockUserId);

      expect(detail.userId).toBe(mockUserId);
      expect(detail.email).toBe(mockAdminEmail);
      expect(detail.currentBalance).toBe(100);
      expect(detail.payments).toHaveLength(1);
      expect(detail.creditTransactions).toHaveLength(1);
      expect(detail.expectedBalance).toBe(100); // 트랜잭션 amount 합산
    });

    it('유저가 없으면 NotFoundException 발생', async () => {
      (userRepository.findOne as jest.Mock).mockResolvedValue(null);
      (creditRepository.findOne as jest.Mock).mockResolvedValue(null);
      (paymentRepository.find as jest.Mock).mockResolvedValue([]);
      (txRepository.find as jest.Mock).mockResolvedValue([]);

      await expect(service.getUserReconciliationDetail('non-existent-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────
  // adjustCredit
  // ──────────────────────────────
  describe('adjustCredit', () => {
    it('크레딧 추가 성공', async () => {
      const mockCredit = { userId: mockUserId, balance: 100 };

      dataSource.transaction.mockImplementationOnce(
        async (cb: (manager: any) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: unknown) => {
              if (entity === Credit) {
                return {
                  createQueryBuilder: jest.fn().mockReturnValue({
                    setLock: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    getOne: jest.fn().mockResolvedValue(mockCredit),
                  }),
                  update: jest.fn().mockResolvedValue({ affected: 1 }),
                };
              }
              if (entity === CreditTransaction) {
                return {
                  create: jest.fn().mockImplementation((d: Partial<CreditTransaction>) => d),
                  save: jest.fn().mockImplementation(async (d: Partial<CreditTransaction>) => ({
                    ...d,
                    id: 'adjust-tx-id',
                  })),
                };
              }
              return {};
            }),
          };
          return cb(manager);
        },
      );

      const dto: AdjustCreditDto = { userId: mockUserId, amount: 50, reason: '프로모션 지급' };
      const result = await service.adjustCredit(dto);

      expect(result.previousBalance).toBe(100);
      expect(result.newBalance).toBe(150);
      expect(result.adjustment).toBe(50);
      expect(result.transactionId).toBe('adjust-tx-id');
    });

    it('크레딧 차감 — 잔액 초과 시 BadRequestException', async () => {
      const mockCredit = { userId: mockUserId, balance: 30 };

      dataSource.transaction.mockImplementationOnce(
        async (cb: (manager: any) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: unknown) => {
              if (entity === Credit) {
                return {
                  createQueryBuilder: jest.fn().mockReturnValue({
                    setLock: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    getOne: jest.fn().mockResolvedValue(mockCredit),
                  }),
                  update: jest.fn(),
                };
              }
              return {};
            }),
          };
          return cb(manager);
        },
      );

      const dto: AdjustCreditDto = {
        userId: mockUserId,
        amount: -100,
        reason: '테스트 차감',
      };

      await expect(service.adjustCredit(dto)).rejects.toThrow(BadRequestException);
    });

    it('amount=0 이면 BadRequestException', async () => {
      const dto: AdjustCreditDto = { userId: mockUserId, amount: 0, reason: '0 조정' };
      await expect(service.adjustCredit(dto)).rejects.toThrow(BadRequestException);
    });

    it('크레딧 레코드 없으면 NotFoundException', async () => {
      dataSource.transaction.mockImplementationOnce(
        async (cb: (manager: any) => Promise<unknown>) => {
          const manager = {
            getRepository: jest.fn().mockImplementation((entity: unknown) => {
              if (entity === Credit) {
                return {
                  createQueryBuilder: jest.fn().mockReturnValue({
                    setLock: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    getOne: jest.fn().mockResolvedValue(null),
                  }),
                };
              }
              return {};
            }),
          };
          return cb(manager);
        },
      );

      const dto: AdjustCreditDto = { userId: 'ghost-id', amount: 10, reason: '없는 유저' };
      await expect(service.adjustCredit(dto)).rejects.toThrow(NotFoundException);
    });
  });
});
