import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { TawkToService } from '../tawk-to.service';

jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

const mockCreate = jest.fn();
jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

describe('TawkToService', () => {
  let service: TawkToService;

  beforeEach(async () => {
    jest.clearAllMocks();
    (mockedAxios.post as jest.Mock).mockResolvedValue({ data: {} });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TawkToService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, fallback?): string => {
              const map: Record<string, string> = {
                ANTHROPIC_API_KEY: 'test-key',
                TAWKTO_API_KEY: 'tawk-key',
                TAWKTO_PROPERTY_ID: 'prop-1',
                ANTHROPIC_MODEL: 'claude-test',
              };
              return map[key] ?? fallback ?? null;
            }),
          },
        },
      ],
    }).compile();
    service = module.get<TawkToService>(TawkToService);
  });

  it('should ignore non-chat:start events', async () => {
    await service.handleWebhook({ event: 'chat:end', chatId: 'c1' });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('should skip when chatId or text is missing', async () => {
    await service.handleWebhook({ event: 'chat:start' });
    expect(mockCreate).not.toHaveBeenCalled();

    await service.handleWebhook({ event: 'chat:start', chatId: 'c1', message: {} });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should escalate on hard block keywords without calling Claude', async () => {
    await service.handleWebhook({
      event: 'chat:start',
      chatId: 'c1',
      message: { text: '환불 요청합니다' },
      visitor: { name: '테스터' },
    });

    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/property/prop-1/chat/c1/message'),
      expect.objectContaining({ body: expect.stringContaining('전문 담당자') }),
      expect.any(Object),
    );
  });

  it('should call Claude and send response for normal messages', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: 'Free는 3개, Pro는 무제한입니다.' }],
    });

    await service.handleWebhook({
      event: 'chat:start',
      chatId: 'c1',
      message: { text: '캔버스 몇 개 만들 수 있나요?' },
      visitor: { name: '사용자' },
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: 'user', content: expect.stringContaining('캔버스 몇 개') }],
      }),
    );
    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/property/prop-1/chat/c1/message'),
      expect.objectContaining({ body: 'Free는 3개, Pro는 무제한입니다.' }),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer tawk-key' }),
      }),
    );
  });

  it('should send escalation when Claude returns ESCALATE', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: 'ESCALATE' }],
    });

    await service.handleWebhook({
      event: 'chat:start',
      chatId: 'c1',
      message: { text: '너무 화가 나요' },
    });

    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/chat/c1/message'),
      expect.objectContaining({ body: expect.stringContaining('전문 담당자') }),
      expect.any(Object),
    );
  });

  it('should send escalation when Claude API fails', async () => {
    mockCreate.mockRejectedValue(new Error('timeout'));

    await service.handleWebhook({
      event: 'chat:start',
      chatId: 'c1',
      message: { text: '일반 질문입니다' },
    });

    expect(mockedAxios.post).toHaveBeenCalled();
  });

  describe('isHardBlocked', () => {
    it('should detect hard block keywords', () => {
      expect(service.isHardBlocked('결제 오류가 발생했어요')).toBe(true);
      expect(service.isHardBlocked('계정 해킹 당한 것 같아요')).toBe(true);
      expect(service.isHardBlocked('씨발')).toBe(true);
    });

    it('should pass normal messages', () => {
      expect(service.isHardBlocked('캔버스 사용법 알려주세요')).toBe(false);
      expect(service.isHardBlocked('요금제가 궁금해요')).toBe(false);
    });
  });

  describe('sendMessage', () => {
    it('should skip when API key is missing', async () => {
      // Create service without API key
      const module = await Test.createTestingModule({
        providers: [
          TawkToService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string, fallback?): string => {
                if (key === 'ANTHROPIC_API_KEY') return 'test';
                return fallback ?? null;
              }),
            },
          },
        ],
      }).compile();
      const svc = module.get<TawkToService>(TawkToService);

      await svc.sendMessage('c1', 'test');
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });
  });
});
