import { Test, TestingModule } from '@nestjs/testing';
import { SttConfigController } from '../stt-config.controller';
import { SttConfigService } from '../stt-config.service';

describe('SttConfigController', () => {
  let controller: SttConfigController;
  const mockService = {
    getConfig: jest.fn().mockReturnValue({
      wsUrl: 'wss://stt.example.com/ws/stt',
      provider: 'canvas-stt-ws',
      fallbackProviders: ['whisper', 'webspeech'],
      chunkSeconds: 0,
    }),
  };

  beforeEach(async () => {
    mockService.getConfig.mockClear();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SttConfigController],
      providers: [{ provide: SttConfigService, useValue: mockService }],
    })
      // JwtAuthGuard depends on external strategy; override to no-op for the controller-only test
      .overrideGuard(require('../../../auth/guards/jwt-auth.guard').JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<SttConfigController>(SttConfigController);
  });

  it('returns config from service', () => {
    const result = controller.getConfig();
    expect(result.wsUrl).toBe('wss://stt.example.com/ws/stt');
    expect(result.provider).toBe('canvas-stt-ws');
    expect(mockService.getConfig).toHaveBeenCalledTimes(1);
  });
});
