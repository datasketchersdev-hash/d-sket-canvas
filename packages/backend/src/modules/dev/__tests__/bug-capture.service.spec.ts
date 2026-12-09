import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { BugCaptureService } from '../bug-capture.service';
import { RegressionCorpus } from '../../../entities/regression-corpus.entity';

describe('BugCaptureService', () => {
  let service: BugCaptureService;
  let mockRepo: {
    create: jest.Mock;
    save: jest.Mock;
  };
  let mockConfigService: {
    get: jest.Mock;
  };

  beforeEach(async () => {
    mockRepo = {
      create: jest.fn(data => ({ id: 'test-uuid', ...data })),
      save: jest.fn(entity => Promise.resolve({ ...entity, id: 'test-uuid' })),
    };

    mockConfigService = {
      get: jest.fn((key: string, defaultVal?): string => {
        const config: Record<string, string> = {
          GITLAB_TOKEN: '',
          GITLAB_PROJECT_ID: 'd-sket/core/d-sket-canvas',
          TELEGRAM_BOT_TOKEN: '',
          TELEGRAM_CHAT_ID: '',
        };
        return config[key] ?? defaultVal ?? undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BugCaptureService,
        {
          provide: getRepositoryToken(RegressionCorpus),
          useValue: mockRepo,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<BugCaptureService>(BugCaptureService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('saves regression corpus entry', async () => {
    const result = await service.capture({
      fixtureId: 'meeting-1on1-001',
      mode: 'meeting',
      prompt: 'test prompt',
      transcript: 'hello world',
      result: { nodes: [], edges: [] },
      label: 'awkward',
      reason: 'layout looks wrong',
    });

    expect(result.id).toBe('test-uuid');
    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fixtureId: 'meeting-1on1-001',
        userLabel: 'awkward',
        source: 'dev-drawer',
        mode: 'meeting',
      }),
    );
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  it('handles missing optional fields', async () => {
    const result = await service.capture({
      label: 'good',
    });

    expect(result.id).toBe('test-uuid');
    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fixtureId: null,
        transcript: null,
        generatedGraphIR: null,
        userLabel: 'good',
      }),
    );
  });

  it('returns null gitlabIssueUrl when GITLAB_TOKEN not set', async () => {
    const result = await service.capture({
      label: 'awkward',
    });

    expect(result.gitlabIssueUrl).toBeNull();
  });

  it('returns false telegramSent when TELEGRAM_BOT_TOKEN not set', async () => {
    const result = await service.capture({
      label: 'awkward',
    });

    expect(result.telegramSent).toBe(false);
  });

  it('skips GitLab/Telegram for "good" label even when tokens set', async () => {
    // Re-create with tokens
    mockConfigService.get.mockImplementation((key: string, defaultVal?): string => {
      const config: Record<string, string> = {
        GITLAB_TOKEN: 'test-token',
        GITLAB_PROJECT_ID: 'd-sket/core/d-sket-canvas',
        TELEGRAM_BOT_TOKEN: 'test-bot-token',
        TELEGRAM_CHAT_ID: '123456',
      };
      return config[key] ?? defaultVal ?? undefined;
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BugCaptureService,
        { provide: getRepositoryToken(RegressionCorpus), useValue: mockRepo },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    const svc = module.get<BugCaptureService>(BugCaptureService);
    const result = await svc.capture({ label: 'good' });

    // "good" label should skip GitLab and Telegram
    expect(result.gitlabIssueUrl).toBeNull();
    expect(result.telegramSent).toBe(false);
  });
});
