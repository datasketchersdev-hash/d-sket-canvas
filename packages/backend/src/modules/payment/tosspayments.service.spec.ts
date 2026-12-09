import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import {
  TossPaymentsService,
  TossPaymentResponse,
  TossRefundResponse,
} from './tosspayments.service';

describe('TossPaymentsService', () => {
  let service: TossPaymentsService;
  let configService: any;

  beforeEach(async () => {
    const mockConfigService = {
      get: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfigService }],
    }).compile();

    service = module.get<TossPaymentsService>(TossPaymentsService);
    configService = module.get(ConfigService);
  });

  describe('constructor', () => {
    it('should initialize with default values when keys are not provided', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);
      expect(testService).toBeDefined();
    });

    it('should throw InternalServerErrorException when secret key is missing in production', async () => {
      const mockConfig = {
        get: jest.fn((key: string) => {
          if (key === 'NODE_ENV') return 'production';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return '';
          return undefined;
        }),
      };

      expect(() => {
        new TossPaymentsService(mockConfig as unknown as ConfigService);
      }).toThrow(InternalServerErrorException);
    });

    it('should throw InternalServerErrorException when client key is missing in production', async () => {
      const mockConfig = {
        get: jest.fn((key: string) => {
          if (key === 'NODE_ENV') return 'production';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return '';
          return undefined;
        }),
      };

      expect(() => {
        new TossPaymentsService(mockConfig as unknown as ConfigService);
      }).toThrow(InternalServerErrorException);
    });

    it('should warn when secret key is not set in development', async () => {
      const mockConfig = {
        get: jest.fn((key: string) => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return '';
          return undefined;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);
      expect(testService).toBeDefined();
    });
  });

  describe('getClientKey', () => {
    it('should return client key', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key_123';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);
      const key = testService.getClientKey();

      expect(key).toBe('test_client_key_123');
    });
  });

  describe('confirmPayment', () => {
    it('should confirm payment successfully', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse: TossPaymentResponse = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        orderName: 'Test Order',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        approvedAt: new Date().toISOString(),
        totalAmount: 10000,
        balanceAmount: 10000,
        suppliedAmount: 9091,
        vat: 909,
        method: 'CARD',
        version: '2022-11-16',
        card: {
          company: 'Samsung Card',
          number: '1234****5678',
          installmentPlanMonths: 0,
          isInterestFree: false,
          approveNo: 'approve_123',
          useCardPoint: false,
          cardType: 'CREDIT',
          ownerType: 'PERSONAL',
          acquireStatus: 'READY',
        },
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.confirmPayment('payment_key_123', 'order_123', 10000);

      expect(result).toEqual(mockResponse);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/payments/confirm'),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: expect.stringContaining('Basic'),
          }),
        }),
      );
    });

    it('should throw BadRequestException when payment confirmation fails', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: false,
          json: () =>
            Promise.resolve({
              code: 'PAYMENT_DECLINED',
              message: 'Payment was declined',
            }),
        } as Response),
      );

      await expect(testService.confirmPayment('invalid_key', 'order_123', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when TossPayments is not configured', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return ''; // Empty secret key
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      await expect(testService.confirmPayment('key', 'order', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getPayment', () => {
    it('should retrieve payment details', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse: TossPaymentResponse = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        orderName: 'Test Order',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        totalAmount: 10000,
        balanceAmount: 10000,
        suppliedAmount: 9091,
        vat: 909,
        method: 'CARD',
        version: '2022-11-16',
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.getPayment('payment_key_123');

      expect(result).toEqual(mockResponse);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/payments/payment_key_123'),
        expect.objectContaining({
          method: 'GET',
        }),
      );
    });
  });

  describe('cancelPayment', () => {
    it('should cancel full payment', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse: TossRefundResponse = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        status: 'CANCELED',
        cancels: [
          {
            cancelAmount: 10000,
            cancelReason: 'Customer request',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 0,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction_123',
          },
        ],
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.cancelPayment('payment_key_123', 'Customer request');

      expect(result).toEqual(mockResponse);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/payments/payment_key_123/cancel'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });

    it('should cancel partial payment with specific amount', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse: TossRefundResponse = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        status: 'PARTIALLY_CANCELED',
        cancels: [
          {
            cancelAmount: 5000,
            cancelReason: 'Partial refund',
            taxFreeAmount: 0,
            taxExemptionAmount: 0,
            refundableAmount: 5000,
            easyPayDiscountAmount: 0,
            canceledAt: new Date().toISOString(),
            transactionKey: 'transaction_123',
          },
        ],
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.cancelPayment('payment_key_123', 'Partial refund', 5000);

      expect(result.cancels[0]?.cancelAmount).toBe(5000);
    });
  });

  describe('issueBillingKey', () => {
    it('should issue billing key successfully', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse = {
        billingKey: 'bill-test',
        customerKey: 'customer_key_123',
        card: {
          company: 'Samsung Card',
          number: '1234****5678',
          cardType: 'CREDIT',
        },
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.issueBillingKey('auth_key_123', 'customer_key_123');

      expect(result.billingKey).toBe('bill-test');
      expect(result.customerKey).toBe('customer_key_123');
      expect(result.cardInfo).toBeDefined();
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/billing/authorizations/issue'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });
  });

  describe('chargeBillingKey', () => {
    it('should charge subscription using billing key', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const mockResponse: TossPaymentResponse = {
        paymentKey: 'payment_key_123',
        orderId: 'order_123',
        orderName: 'Monthly subscription',
        status: 'DONE',
        requestedAt: new Date().toISOString(),
        totalAmount: 29000,
        balanceAmount: 29000,
        suppliedAmount: 26364,
        vat: 2636,
        method: 'CARD',
        version: '2022-11-16',
      };

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        } as Response),
      );

      const result = await testService.chargeBillingKey(
        'bill-test',
        'customer_key_123',
        29000,
        'order_123',
        'Monthly subscription',
      );

      expect(result.status).toBe('DONE');
      expect(result.totalAmount).toBe(29000);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/billing/bill-test'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });
  });

  describe('createPaymentLink', () => {
    it('should create payment link successfully', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key_123';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              link: 'https://pay.tosspayments.com/payment/abc123xyz',
            }),
        } as Response),
      );

      const result = await testService.createPaymentLink(
        'order_123',
        'Test Order',
        10000,
        'https://example.com/success',
        'https://example.com/fail',
      );

      expect(result).toBe('https://pay.tosspayments.com/payment/abc123xyz');
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/payment-links'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });
  });

  describe('validateWebhookSignature', () => {
    it('should validate valid webhook signature', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return 'webhook_secret_123';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      // Generate a valid signature for TossPayments signed webhook events.
      const crypto = require('crypto');
      const body = '{"orderId":"order_123","status":"DONE"}';
      const transmissionTime = '2026-05-12T00:00:00+09:00';
      const expectedSignature = crypto
        .createHmac('sha256', 'webhook_secret_123')
        .update(`${body}:${transmissionTime}`)
        .digest('base64');

      const result = testService.validateWebhookSignature(
        body,
        transmissionTime,
        expectedSignature,
      );

      expect(result).toBe(true);
    });

    it('should reject the stale body-only signature shape', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return 'webhook_secret_123';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const crypto = require('crypto');
      const body = '{"orderId":"order_123","status":"DONE"}';
      const staleBodyOnlySignature = crypto
        .createHmac('sha256', 'webhook_secret_123')
        .update(body)
        .digest('base64');

      const result = testService.validateWebhookSignature(
        body,
        '2026-05-12T00:00:00+09:00',
        staleBodyOnlySignature,
      );

      expect(result).toBe(false);
    });

    it('should reject invalid webhook signature', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return 'webhook_secret_123';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const body = '{"orderId":"order_123","status":"DONE"}';
      const invalidSignature = 'invalid_signature_123';

      const result = testService.validateWebhookSignature(
        body,
        '2026-05-12T00:00:00+09:00',
        invalidSignature,
      );

      expect(result).toBe(false);
    });

    it('should reject webhook when secret is not set in non-production (#959)', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return ''; // Empty secret
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      // Signature validation must always be enforced regardless of environment
      const result = testService.validateWebhookSignature(
        '{"data":"test"}',
        '2026-05-12T00:00:00+09:00',
        'any_signature',
      );

      expect(result).toBe(false);
    });

    it('should reject webhook when secret is missing in production', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'production';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return ''; // Missing secret
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const result = testService.validateWebhookSignature(
        '{"data":"test"}',
        '2026-05-12T00:00:00+09:00',
        'any_signature',
      );

      expect(result).toBe(false);
    });

    it('should reject webhook with missing signature', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return 'webhook_secret_123';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const result = testService.validateWebhookSignature(
        '{"data":"test"}',
        '2026-05-12T00:00:00+09:00',
        '',
      );

      expect(result).toBe(false);
    });

    it('should reject signed webhook without transmission time', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          if (key === 'TOSSPAYMENTS_WEBHOOK_SECRET') return 'webhook_secret_123';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      const result = testService.validateWebhookSignature('{"data":"test"}', '', 'signature');

      expect(result).toBe(false);
    });
  });

  describe('error handling', () => {
    it('should handle network error gracefully', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      global.fetch = jest.fn(() => Promise.reject(new Error('Network error')));

      await expect(testService.confirmPayment('key', 'order', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should handle malformed JSON response', async () => {
      const mockConfig = {
        get: jest.fn((key: string, defaultValue?): string => {
          if (key === 'NODE_ENV') return 'development';
          if (key === 'TOSSPAYMENTS_CLIENT_KEY') return 'test_client_key';
          if (key === 'TOSSPAYMENTS_SECRET_KEY') return 'test_secret_key';
          return defaultValue;
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [TossPaymentsService, { provide: ConfigService, useValue: mockConfig }],
      }).compile();

      const testService = module.get<TossPaymentsService>(TossPaymentsService);

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.reject(new Error('Invalid JSON')),
        } as Response),
      );

      await expect(testService.confirmPayment('key', 'order', 10000)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
