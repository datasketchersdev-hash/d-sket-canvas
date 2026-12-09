import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { TawkToController } from '../tawk-to.controller';
import { TawkToService } from '../tawk-to.service';

describe('TawkToController', () => {
  let controller: TawkToController;
  const mockTawkToService = { handleWebhook: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TawkToController],
      providers: [
        { provide: TawkToService, useValue: mockTawkToService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, fallback?): string => {
              if (key === 'TAWKTO_ENABLED') return 'true';
              return fallback ?? null;
            }),
          },
        },
      ],
    }).compile();
    controller = module.get<TawkToController>(TawkToController);
  });

  it('should return ok and call service asynchronously', async () => {
    const payload = { event: 'chat:start', chatId: 'c1', message: { text: 'hi' } } as any;
    const result = await controller.handleWebhook(payload);

    expect(result).toEqual({ ok: true });
    // Service called fire-and-forget
    expect(mockTawkToService.handleWebhook).toHaveBeenCalledWith(payload);
  });

  it('should skip processing when disabled', async () => {
    // Create disabled controller
    const module = await Test.createTestingModule({
      controllers: [TawkToController],
      providers: [
        { provide: TawkToService, useValue: mockTawkToService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, fallback?): string => {
              if (key === 'TAWKTO_ENABLED') return 'false';
              return fallback ?? null;
            }),
          },
        },
      ],
    }).compile();
    const ctrl = module.get<TawkToController>(TawkToController);

    const result = await ctrl.handleWebhook({ event: 'chat:start' } as any);

    expect(result).toEqual({ ok: true });
    expect(mockTawkToService.handleWebhook).not.toHaveBeenCalled();
  });

  it('should not throw when service handler rejects', async () => {
    mockTawkToService.handleWebhook.mockRejectedValue(new Error('boom'));

    const result = await controller.handleWebhook({ event: 'chat:start' } as any);
    expect(result).toEqual({ ok: true });
  });
});
