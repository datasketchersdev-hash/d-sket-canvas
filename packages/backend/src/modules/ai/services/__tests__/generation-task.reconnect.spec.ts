import { Test, TestingModule } from '@nestjs/testing';
import {
  GenerationTaskService,
  GenerationEventType,
  GenerationTask,
} from '../generation-task.service';
import { GenerationTaskStatus } from '../../dto/generate-response.dto';
import { DiagramType } from '../../providers/llm-provider.interface';
import { RedisConfigService } from '../../../../common/config/redis.config';
import { AiService } from '../../ai.service';
import { LayoutService } from '../../layout/layout.service';
import { UserAiKeyService } from '../user-ai-key.service';

/**
 * #1078 — SSE reconnect: verify that a completed task returns a COMPLETED
 * event so reconnecting clients receive the result instead of getting nothing.
 */
describe('GenerationTaskService — SSE reconnect (#1078)', () => {
  let service: GenerationTaskService;

  const TASK_ID = 'task-abc';

  const makeTask = (
    status: GenerationTaskStatus,
    extra: Partial<GenerationTask> = {},
  ): GenerationTask => ({
    taskId: TASK_ID,
    userId: 'user-1',
    status,
    request: { prompt: 'test', diagramType: DiagramType.FLOWCHART },
    creditsUsed: 0,
    estimatedCredits: 5,
    createdAt: new Date(),
    ...extra,
  });

  const mockRedis = {
    get: jest.fn(),
    set: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    lrange: jest.fn().mockResolvedValue([]),
    pipeline: jest.fn().mockReturnValue({ exec: jest.fn() }),
    duplicate: jest.fn().mockReturnValue({ subscribe: jest.fn(), on: jest.fn() }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockRedis.get.mockResolvedValue(null);
    mockRedis.lrange.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GenerationTaskService,
        {
          provide: RedisConfigService,
          useValue: { getClient: jest.fn().mockReturnValue(mockRedis) },
        },
        { provide: AiService, useValue: {} },
        { provide: LayoutService, useValue: {} },
        { provide: UserAiKeyService, useValue: {} },
      ],
    }).compile();

    service = module.get<GenerationTaskService>(GenerationTaskService);
  });

  afterEach(async () => {
    await service.onModuleDestroy?.();
  });

  it('#1078: COMPLETED task returns a COMPLETED event on reconnect', async () => {
    const completedTask = makeTask(GenerationTaskStatus.COMPLETED, {
      result: { nodeCount: 5, edgeCount: 4 },
      completedAt: new Date(),
    });

    jest.spyOn(service, 'getTask').mockResolvedValue(completedTask);

    // Access private method via type cast
    const event = await (service as any).buildCatchupEvent(TASK_ID, 0);

    expect(event).not.toBeNull();
    expect(event.type).toBe(GenerationEventType.COMPLETED);
    expect(event.data).toBe(completedTask);
    expect(event.taskId).toBe(TASK_ID);
  });

  it('#1078: PROCESSING task returns a CATCHUP event (existing behavior)', async () => {
    const processingTask = makeTask(GenerationTaskStatus.PROCESSING);

    jest.spyOn(service, 'getTask').mockResolvedValue(processingTask);
    mockRedis.get.mockResolvedValue('3');

    const event = await (service as any).buildCatchupEvent(TASK_ID, 0);

    expect(event).not.toBeNull();
    expect(event.type).toBe(GenerationEventType.CATCHUP);
  });

  it('#1078: FAILED task returns null (no result to replay)', async () => {
    const failedTask = makeTask(GenerationTaskStatus.FAILED, {
      error: { code: 'PROVIDER_ERROR', message: 'timeout' },
    });

    jest.spyOn(service, 'getTask').mockResolvedValue(failedTask);

    const event = await (service as any).buildCatchupEvent(TASK_ID, 0);

    expect(event).toBeNull();
  });

  it('#1078: null task (expired/missing) returns null', async () => {
    jest.spyOn(service, 'getTask').mockResolvedValue(null);

    const event = await (service as any).buildCatchupEvent(TASK_ID, 0);

    expect(event).toBeNull();
  });
});
