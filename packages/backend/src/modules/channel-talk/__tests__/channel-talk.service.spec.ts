import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ChannelTalkService } from '../channel-talk.service';

// Mock axios
jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

// Mock Anthropic — default export
const mockCreate = jest.fn();
jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

describe('ChannelTalkService', () => {
  let service: ChannelTalkService;
  const mockConfigService = {
    get: jest.fn((key: string, fallback?): string => {
      const map: Record<string, string> = {
        ANTHROPIC_API_KEY: 'test-key',
        CHANNEL_TALK_API_SECRET: 'test-secret',
        CHANNEL_TALK_CHANNEL_ID: 'ch-1',
        ANTHROPIC_MODEL: 'claude-test',
      };
      return map[key] ?? fallback ?? null;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    (mockedAxios.post as jest.Mock).mockResolvedValue({ data: {} });
    (mockedAxios.put as jest.Mock).mockResolvedValue({ data: {} });
    mockConfigService.get.mockImplementation((key: string, fallback?): string => {
      const map: Record<string, string> = {
        ANTHROPIC_API_KEY: 'test-key',
        CHANNEL_TALK_API_SECRET: 'test-secret',
        CHANNEL_TALK_CHANNEL_ID: 'ch-1',
        ANTHROPIC_MODEL: 'claude-test',
      };
      return map[key] ?? fallback ?? null;
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [ChannelTalkService, { provide: ConfigService, useValue: mockConfigService }],
    }).compile();
    service = module.get<ChannelTalkService>(ChannelTalkService);
  });

  it('should ignore non-userMessage webhook types', async () => {
    await service.handleWebhook({
      type: 'botMessage',
      entity: { id: '1', chatId: 'c1', text: 'hello', createdAt: Date.now() },
    });
    expect(mockedAxios.post).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should escalate on hard block keywords without calling Claude', async () => {
    await service.handleWebhook({
      type: 'userMessage',
      entity: { id: '1', chatId: 'c1', text: '환불 요청합니다', createdAt: Date.now() },
      refers: { user: { id: 'u1', name: '테스터' } },
    });

    // Should send escalation message but NOT call Claude
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/user-chats/c1/messages'),
      expect.objectContaining({ botName: 'D-SKET 지원봇' }),
      expect.any(Object),
    );
  });

  it('should call Claude and send response for normal messages', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: '안녕하세요! 도움이 필요하시면 말씀해주세요.' }],
    });

    await service.handleWebhook({
      type: 'userMessage',
      entity: {
        id: '1',
        chatId: 'c1',
        text: '캔버스 몇 개까지 만들 수 있나요?',
        createdAt: Date.now(),
      },
      refers: { user: { id: 'u1', name: '사용자' } },
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: 'user', content: expect.stringContaining('캔버스 몇 개') }],
      }),
    );
    expect(mockedAxios.post).toHaveBeenCalledWith(
      expect.stringContaining('/user-chats/c1/messages'),
      expect.objectContaining({ plainText: '안녕하세요! 도움이 필요하시면 말씀해주세요.' }),
      expect.any(Object),
    );
  });

  it('should escalate when Claude returns ESCALATE', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: 'ESCALATE' }],
    });

    await service.handleWebhook({
      type: 'userMessage',
      entity: { id: '1', chatId: 'c1', text: '너무 화가 나요', createdAt: Date.now() },
    });

    // Escalation sends message + tags + bot disable
    expect(mockedAxios.post).toHaveBeenCalled();
    expect(mockedAxios.put).toHaveBeenCalled();
  });

  it('should escalate when Claude returns null (API error)', async () => {
    mockCreate.mockRejectedValue(new Error('API timeout'));

    await service.handleWebhook({
      type: 'userMessage',
      entity: { id: '1', chatId: 'c1', text: '일반 질문입니다', createdAt: Date.now() },
    });

    // Should escalate on null response
    expect(mockedAxios.post).toHaveBeenCalled();
  });
});
