import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../../common/errors';
import { v4 as uuid } from 'uuid';
import {
  Subject,
  Observable,
  filter,
  map,
  merge,
  from,
  takeWhile,
  timeout,
  catchError,
  EMPTY,
} from 'rxjs';
import Redis from 'ioredis';
import { RedisConfigService } from '../../../common/config/redis.config';
import {
  GenerateCanvasDto,
  DiagramType,
  DiagramStyle,
  DiagramLanguage,
} from '../dto/generate-canvas.dto';
import { GenerationTaskStatus } from '../dto/generate-response.dto';
import { AiService, GenerateCanvasRequest } from '../ai.service';
import { LayoutService } from '../layout';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { GenerateChunkType, NodeChunkData, EdgeChunkData } from '../providers';
import { UserAiKeyService } from './user-ai-key.service';
import { AiProvider } from '../../../entities/user-ai-key.entity';
import { PromptBuilderService } from '../prompts/prompt-builder.service';
import { ClaudeProvider } from '../providers/claude.provider';
import { CanvasService } from '../../canvas/canvas.service';

/**
 * Generation task data structure
 */
export interface GenerationTask {
  taskId: string;
  userId: string;
  status: GenerationTaskStatus;
  request: {
    prompt: string;
    diagramType: DiagramType;
    style?: DiagramStyle | undefined;
    maxNodes?: number | undefined;
    canvasId?: string | undefined;
    language?: DiagramLanguage | undefined;
    /** Preferred AI provider for BYOK routing ('anthropic' | 'openai' | 'gemini') */
    provider?: string | undefined;
    /** Specific model ID override */
    model?: string | undefined;
  };
  progress?:
    | {
        percentage: number;
        currentStep: string;
        totalSteps: number;
        currentStepNumber: number;
      }
    | undefined;
  result?:
    | {
        nodeCount: number;
        edgeCount: number;
        canvasId?: string | undefined;
        thumbnailUrl?: string | undefined;
      }
    | undefined;
  error?:
    | {
        code: string;
        message: string;
        details?: Record<string, unknown> | undefined;
      }
    | undefined;
  creditsUsed: number;
  estimatedCredits: number;
  createdAt: Date;
  startedAt?: Date | undefined;
  completedAt?: Date | undefined;
  /** Persisted in Redis on completion — enables late SSE subscribers to receive full result */
  generatedNodes?: unknown[] | undefined;
  generatedEdges?: unknown[] | undefined;
  /** #950: Monotonically increasing sequence counter — incremented on each node/edge event */
  streamSeq?: number | undefined;
}

/**
 * Generation event types (internal)
 */
export enum GenerationEventType {
  STATUS_CHANGED = 'status_changed',
  PROGRESS_UPDATED = 'progress_updated',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  NODE_CREATED = 'node_created',
  EDGE_CREATED = 'edge_created',
  /** #950: Synthetic event sent on reconnect — delivers all nodes/edges generated so far */
  CATCHUP = 'catchup',
}

/**
 * SSE event types (frontend-compatible)
 */
export enum SSEEventType {
  PROGRESS = 'progress',
  NODE = 'node',
  EDGE = 'edge',
  COMPLETE = 'complete',
  ERROR = 'error',
  /** #950: Catchup event sent on reconnect — replaces partial FE state with server state */
  CATCHUP = 'catchup',
}

/**
 * SSE event data structure for frontend
 */
export interface SSEEventData {
  type: SSEEventType;
  /** #950: Monotonically increasing sequence number per task — used for dedup on reconnect */
  seq?: number | undefined;
  progress?: number | undefined;
  step?: string | undefined;
  message?: string | undefined;
  node?: unknown | undefined;
  edge?: unknown | undefined;
  result?:
    | {
        nodes: unknown[];
        edges: unknown[];
        nodeCount: number;
        edgeCount: number;
        creditsUsed: number;
        canvasId?: string | undefined;
      }
    | undefined;
  error?: string | undefined;
  /** #950: Catchup payload — all nodes/edges generated so far (sent on reconnect) */
  catchupNodes?: unknown[] | undefined;
  catchupEdges?: unknown[] | undefined;
}

/**
 * Generation event data
 */
export interface GenerationEvent {
  taskId: string;
  type: GenerationEventType;
  data: Partial<GenerationTask>;
  timestamp: Date;
  /** #950: Sequence number assigned at emit time — preserved through Redis Pub/Sub */
  seq?: number;
}

/**
 * Redis key prefix for generation tasks
 */
const TASK_KEY_PREFIX = 'ai:generation:task:';
const TASK_LIST_KEY_PREFIX = 'ai:generation:user:';
/** #950: Per-task streamed node/edge lists for catchup on reconnect */
const STREAMED_NODES_KEY_PREFIX = 'ai:generation:streamed:nodes:';
const STREAMED_EDGES_KEY_PREFIX = 'ai:generation:streamed:edges:';
const STREAM_SEQ_KEY_PREFIX = 'ai:generation:seq:';

/**
 * Task expiry configuration
 * Task data expires after 24 hours
 * User task list expires after 30 days (to maintain history reference)
 */
const TASK_EXPIRY_SECONDS = 86400; // 24 hours
const USER_TASK_LIST_EXPIRY_SECONDS = 86400 * 30; // 30 days

/**
 * Redis Pub/Sub channel name for cross-pod event propagation
 */
const AI_EVENTS_CHANNEL = 'ai:generation:events';

/**
 * Generation Task Service
 *
 * Manages async AI generation tasks with Redis persistence.
 * Provides task creation, status tracking, and real-time event streaming.
 *
 * NOTE: Uses Redis Pub/Sub for cross-pod event propagation.
 * In a multi-pod deployment (replicaCount > 1), in-memory Subject is NOT shared.
 * All events are published to Redis and each pod's subscriber relays them locally.
 */
/**
 * Map of taskId -> AbortController for cancellation support.
 * Moved from AiController so that cancellation logic lives next to
 * the async-processing logic that initiates the AbortController.
 */
const taskAbortControllers = new Map<string, AbortController>();

@Injectable()
export class GenerationTaskService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GenerationTaskService.name);
  private readonly eventSubject = new Subject<GenerationEvent>();
  private subClient: Redis | null = null;

  constructor(
    private readonly redisService: RedisConfigService,
    private readonly aiService: AiService,
    private readonly layoutService: LayoutService,
    private readonly userAiKeyService: UserAiKeyService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly claudeProvider: ClaudeProvider,
    private readonly canvasService: CanvasService,
  ) {}

  /**
   * Initialize Redis Pub/Sub subscriber for cross-pod event propagation.
   * Each pod subscribes to the shared channel and relays events to local eventSubject.
   */
  async onModuleInit(): Promise<void> {
    const masterClient = this.redisService.getClient();
    this.subClient = masterClient.duplicate();

    this.subClient.on('error', (err: Error) => {
      this.logger.error(`Redis subscriber client error: ${err.message}`);
    });

    await this.subClient.subscribe(AI_EVENTS_CHANNEL);
    this.logger.log(`Subscribed to Redis Pub/Sub channel: ${AI_EVENTS_CHANNEL}`);

    this.subClient.on('message', (channel: string, message: string): void => {
      if (channel !== AI_EVENTS_CHANNEL) return;
      try {
        const event: GenerationEvent = JSON.parse(message);
        // Restore Date objects from JSON
        event.timestamp = new Date(event.timestamp);
        this.eventSubject.next(event);
      } catch (err) {
        this.logger.error(`Failed to parse Redis Pub/Sub message: ${err}`);
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.subClient) {
      await this.subClient.quit();
      this.subClient = null;
    }
  }

  /**
   * Create a new generation task
   */
  async createTask(
    userId: string,
    dto: GenerateCanvasDto,
    estimatedCredits: number,
  ): Promise<GenerationTask> {
    const taskId = uuid();
    const now = new Date();

    const task: GenerationTask = {
      taskId,
      userId,
      status: GenerationTaskStatus.PENDING,
      request: {
        prompt: dto.prompt,
        diagramType: dto.diagramType,
        style: dto.style,
        maxNodes: dto.maxNodes,
        canvasId: dto.canvasId,
        language: dto.language,
        provider: dto.provider,
        model: dto.model,
      },
      creditsUsed: 0,
      estimatedCredits,
      createdAt: now,
    };

    // Store task in Redis
    const redis = this.redisService.getClient();
    const taskKey = `${TASK_KEY_PREFIX}${taskId}`;
    const userTasksKey = `${TASK_LIST_KEY_PREFIX}${userId}`;

    const results = await redis
      .multi()
      .set(taskKey, JSON.stringify(task), 'EX', TASK_EXPIRY_SECONDS)
      .lpush(userTasksKey, taskId)
      .ltrim(userTasksKey, 0, 99) // Keep last 100 tasks per user
      .expire(userTasksKey, USER_TASK_LIST_EXPIRY_SECONDS)
      .exec();

    if (results === null) {
      this.logger.error(`Redis transaction failed (exec returned null) for task: ${taskId}`);
      throw new Error(`Failed to persist generation task ${taskId}: Redis transaction was aborted`);
    }

    this.logger.log(`Created generation task: ${taskId} for user: ${userId}`);

    // Emit creation event
    this.emitEvent(taskId, GenerationEventType.STATUS_CHANGED, task);

    return task;
  }

  /**
   * Get a task by ID
   */
  async getTask(taskId: string): Promise<GenerationTask | null> {
    const redis = this.redisService.getClient();
    const taskKey = `${TASK_KEY_PREFIX}${taskId}`;

    const data = await redis.get(taskKey);
    if (!data) {
      return null;
    }

    const task = JSON.parse(data) as GenerationTask;

    // Convert date strings back to Date objects
    task.createdAt = new Date(task.createdAt);
    if (task.startedAt) task.startedAt = new Date(task.startedAt);
    if (task.completedAt) task.completedAt = new Date(task.completedAt);

    return task;
  }

  /**
   * Get a task by ID with user validation
   */
  async getTaskForUser(taskId: string, userId: string): Promise<GenerationTask> {
    const task = await this.getTask(taskId);

    if (!task) {
      throw new NotFoundException(`Generation task not found: ${taskId}`);
    }

    if (task.userId !== userId) {
      throw new NotFoundException(`Generation task not found: ${taskId}`);
    }

    return task;
  }

  /**
   * Update a task
   */
  async updateTask(taskId: string, update: Partial<GenerationTask>): Promise<GenerationTask> {
    const task = await this.getTask(taskId);

    if (!task) {
      throw new NotFoundException(`Generation task not found: ${taskId}`);
    }

    // Merge updates
    const updatedTask: GenerationTask = {
      ...task,
      ...update,
      taskId: task.taskId, // Preserve original taskId
      userId: task.userId, // Preserve original userId
      createdAt: task.createdAt, // Preserve original createdAt
    };

    // Store updated task
    const redis = this.redisService.getClient();
    const taskKey = `${TASK_KEY_PREFIX}${taskId}`;
    await redis.set(taskKey, JSON.stringify(updatedTask), 'EX', TASK_EXPIRY_SECONDS);

    // Determine event type based on status change
    let eventType = GenerationEventType.STATUS_CHANGED;
    if (update.status === GenerationTaskStatus.COMPLETED) {
      eventType = GenerationEventType.COMPLETED;
    } else if (update.status === GenerationTaskStatus.FAILED) {
      eventType = GenerationEventType.FAILED;
    } else if (update.status === GenerationTaskStatus.CANCELLED) {
      eventType = GenerationEventType.CANCELLED;
    } else if (update.progress) {
      eventType = GenerationEventType.PROGRESS_UPDATED;
    }

    // Emit update event
    this.emitEvent(taskId, eventType, updatedTask);

    this.logger.debug(`Updated task ${taskId}: ${JSON.stringify(update)}`);

    return updatedTask;
  }

  /**
   * Start processing a task
   */
  async startTask(taskId: string): Promise<GenerationTask> {
    return this.updateTask(taskId, {
      status: GenerationTaskStatus.PROCESSING,
      startedAt: new Date(),
      progress: {
        percentage: 0,
        currentStep: 'Initializing',
        totalSteps: 4,
        currentStepNumber: 1,
      },
    });
  }

  /**
   * Update task progress
   */
  async updateProgress(
    taskId: string,
    percentage: number,
    currentStep: string,
    currentStepNumber: number,
    totalSteps: number = 4,
  ): Promise<GenerationTask> {
    return this.updateTask(taskId, {
      progress: {
        percentage,
        currentStep,
        currentStepNumber,
        totalSteps,
      },
    });
  }

  /**
   * Complete a task successfully
   */
  async completeTask(
    taskId: string,
    result: GenerationTask['result'],
    creditsUsed: number,
  ): Promise<GenerationTask> {
    return this.updateTask(taskId, {
      status: GenerationTaskStatus.COMPLETED,
      result,
      creditsUsed,
      completedAt: new Date(),
      progress: {
        percentage: 100,
        currentStep: 'Completed',
        totalSteps: 4,
        currentStepNumber: 4,
      },
    });
  }

  /**
   * Fail a task
   */
  async failTask(
    taskId: string,
    error: GenerationTask['error'],
    creditsUsed: number = 0,
  ): Promise<GenerationTask> {
    return this.updateTask(taskId, {
      status: GenerationTaskStatus.FAILED,
      error,
      creditsUsed,
      completedAt: new Date(),
    });
  }

  /**
   * Cancel a task
   */
  async cancelTask(taskId: string, userId: string): Promise<void> {
    const task = await this.getTaskForUser(taskId, userId);

    if (
      task.status === GenerationTaskStatus.COMPLETED ||
      task.status === GenerationTaskStatus.FAILED ||
      task.status === GenerationTaskStatus.CANCELLED
    ) {
      throw new BadRequestException(`Cannot cancel task in status: ${task.status}`);
    }

    await this.updateTask(taskId, {
      status: GenerationTaskStatus.CANCELLED,
      completedAt: new Date(),
    });

    this.logger.log(`Cancelled task ${taskId} by user ${userId}`);
  }

  /**
   * Get user's task history
   */
  async getUserTasks(
    userId: string,
    limit: number = 20,
    offset: number = 0,
  ): Promise<{ tasks: GenerationTask[]; total: number }> {
    const redis = this.redisService.getClient();
    const userTasksKey = `${TASK_LIST_KEY_PREFIX}${userId}`;

    // Get total count
    const total = await redis.llen(userTasksKey);

    // Get task IDs with pagination
    const taskIds = await redis.lrange(userTasksKey, offset, offset + limit - 1);

    // Fetch all tasks
    const tasks: GenerationTask[] = [];
    for (const taskId of taskIds) {
      const task = await this.getTask(taskId);
      if (task) {
        tasks.push(task);
      }
    }

    return { tasks, total };
  }

  /**
   * Subscribe to task events
   */
  subscribeToTask(taskId: string): Observable<GenerationEvent> {
    return this.eventSubject.asObservable().pipe(filter(event => event.taskId === taskId));
  }

  /**
   * Subscribe to task events as SSE MessageEvent
   * NestJS SSE expects simple object with data, id, type, retry fields
   * Converts internal events to frontend-compatible SSE format
   *
   * IMPORTANT: Sends current task state immediately on subscription to avoid
   * race condition where events are lost before SSE connection is established.
   *
   * #950: When lastSeq is provided (reconnect), a CATCHUP event is sent first
   * containing all nodes/edges generated so far, allowing the FE to restore
   * partial state without duplicates.
   */
  subscribeToTaskAsSSE(taskId: string, lastSeq?: number): Observable<MessageEvent> {
    // Create an observable that fetches and emits the current task state first
    const initialState$ = from(this.getTask(taskId)).pipe(
      filter((task): task is GenerationTask => task !== null),
      map(task => {
        // Determine event type based on current task status
        let eventType: GenerationEventType;
        switch (task.status) {
          case GenerationTaskStatus.COMPLETED:
            eventType = GenerationEventType.COMPLETED;
            break;
          case GenerationTaskStatus.FAILED:
            eventType = GenerationEventType.FAILED;
            break;
          case GenerationTaskStatus.CANCELLED:
            eventType = GenerationEventType.CANCELLED;
            break;
          case GenerationTaskStatus.PROCESSING:
            eventType = GenerationEventType.PROGRESS_UPDATED;
            break;
          default:
            eventType = GenerationEventType.STATUS_CHANGED;
        }

        const initialEvent: GenerationEvent = {
          taskId,
          type: eventType,
          data: task,
          timestamp: new Date(),
        };
        return initialEvent;
      }),
    );

    // #950: On reconnect (lastSeq provided), send a catchup event with all streamed
    // nodes/edges so far, so FE can restore partial state without duplicates.
    // On first connect, send the regular initial state (current task progress).
    const prefix$: Observable<GenerationEvent> =
      lastSeq !== undefined
        ? from(this.buildCatchupEvent(taskId, lastSeq)).pipe(
            filter((e): e is GenerationEvent => e !== null),
          )
        : initialState$;

    // Subscribe to live events concurrently with prefix$ to avoid missing events
    // emitted during catchup generation. FE deduplicates using seq numbers.
    const events$ = merge(prefix$, this.subscribeToTask(taskId));

    // Terminal event types that should close the SSE connection
    const terminalTypes = new Set([
      GenerationEventType.COMPLETED,
      GenerationEventType.FAILED,
      GenerationEventType.CANCELLED,
    ]);

    return events$.pipe(
      map(event => ({
        event,
        sseData: this.mapToSSEFormat(event),
      })),
      // Keep emitting until we hit a terminal event (inclusive)
      takeWhile(({ event }) => !terminalTypes.has(event.type), true),
      // Close SSE connection if no events received for 5 minutes
      timeout(5 * 60 * 1000),
      // Gracefully handle timeout (close stream without propagating error → prevents
      // "Cannot set headers after they are sent to the client" crash)
      catchError(err => {
        if (err?.name === 'TimeoutError') {
          this.logger.warn(
            `SSE stream timed out for task ${taskId} — aborting orphaned generation`,
          );
          // #473: Clean up the AbortController so the AI generation loop terminates
          // and does not hold an open HTTP connection or consume credits indefinitely.
          this.abortTask(taskId);
          return EMPTY;
        }
        this.logger.error(`SSE stream error for task ${taskId}: ${err?.message}`);
        // #473: Abort on unexpected stream errors as well to prevent resource leaks
        this.abortTask(taskId);
        return EMPTY;
      }),
      map(
        ({ event, sseData }) =>
          ({
            data: JSON.stringify(sseData),
            id: `${event.taskId}-${event.timestamp.getTime()}`,
          }) as unknown as MessageEvent,
      ),
    );
  }

  /**
   * Map internal GenerationEvent to frontend-compatible SSEEventData
   * #950: All mapped events include the seq field for FE dedup on reconnect.
   */
  private mapToSSEFormat(event: GenerationEvent): SSEEventData {
    const seq = event.seq;

    switch (event.type) {
      case GenerationEventType.CATCHUP: {
        const catchupData = event.data as unknown as {
          catchupNodes: unknown[];
          catchupEdges: unknown[];
        };
        return {
          type: SSEEventType.CATCHUP,
          seq,
          catchupNodes: catchupData.catchupNodes,
          catchupEdges: catchupData.catchupEdges,
        };
      }

      case GenerationEventType.PROGRESS_UPDATED:
        return {
          type: SSEEventType.PROGRESS,
          seq,
          progress: event.data.progress?.percentage || 0,
          step: event.data.progress?.currentStep || '',
          message: event.data.progress?.currentStep || '',
        };

      case GenerationEventType.NODE_CREATED:
        return {
          type: SSEEventType.NODE,
          seq,
          node: (event.data as unknown as { node: unknown }).node,
        };

      case GenerationEventType.EDGE_CREATED: {
        const edgePayload = (event.data as unknown as { edge: unknown }).edge;
        // #1161: wire-level debug — captures exact shape FE receives
        this.logger.debug(`[SSE-WIRE] EDGE_CREATED seq=${seq}: ${JSON.stringify(edgePayload)}`);
        return {
          type: SSEEventType.EDGE,
          seq,
          edge: edgePayload,
        };
      }

      case GenerationEventType.COMPLETED: {
        const completedData = event.data as GenerationTask & {
          generatedNodes?: unknown[];
          generatedEdges?: unknown[];
        };
        return {
          type: SSEEventType.COMPLETE,
          seq,
          result: {
            nodes: completedData.generatedNodes || [],
            edges: completedData.generatedEdges || [],
            nodeCount: completedData.result?.nodeCount || 0,
            edgeCount: completedData.result?.edgeCount || 0,
            creditsUsed: completedData.creditsUsed || 0,
            canvasId: completedData.result?.canvasId,
          },
        };
      }

      case GenerationEventType.FAILED:
        return {
          type: SSEEventType.ERROR,
          seq,
          error: event.data.error?.message || 'Unknown error',
        };

      case GenerationEventType.CANCELLED:
        return {
          type: SSEEventType.ERROR,
          seq,
          error: 'Generation cancelled',
        };

      case GenerationEventType.STATUS_CHANGED:
      default:
        // For status changes, send as progress event
        return {
          type: SSEEventType.PROGRESS,
          seq,
          progress: event.data.progress?.percentage || 0,
          step: event.data.progress?.currentStep || event.data.status || '',
          message: event.data.status || '',
        };
    }
  }

  /**
   * #950: Build a CATCHUP event containing all nodes/edges streamed so far.
   * Returns null if the task is not currently processing (no catchup needed).
   *
   * #1078: If the task is already COMPLETED when the client reconnects, return a
   * COMPLETED event directly so the client receives the result instead of hanging.
   */
  private async buildCatchupEvent(
    taskId: string,
    _lastSeq: number,
  ): Promise<GenerationEvent | null> {
    const task = await this.getTask(taskId);
    if (!task) {
      return null;
    }

    // #1078: Task already finished — return a terminal event so reconnecting
    // clients receive the final result without waiting for a stale live stream.
    if (task.status === GenerationTaskStatus.COMPLETED) {
      return {
        taskId,
        type: GenerationEventType.COMPLETED,
        data: task,
        timestamp: new Date(),
      };
    }

    if (task.status !== GenerationTaskStatus.PROCESSING) {
      return null;
    }

    const redis = this.redisService.getClient();
    const nodesKey = `${STREAMED_NODES_KEY_PREFIX}${taskId}`;
    const edgesKey = `${STREAMED_EDGES_KEY_PREFIX}${taskId}`;
    const seqKey = `${STREAM_SEQ_KEY_PREFIX}${taskId}`;

    const [rawNodes, rawEdges, currentSeqStr] = await Promise.all([
      redis.lrange(nodesKey, 0, -1),
      redis.lrange(edgesKey, 0, -1),
      redis.get(seqKey),
    ]);

    const catchupNodes = rawNodes
      .map(n => {
        try {
          return JSON.parse(n) as unknown;
        } catch (err) {
          this.logger.warn(
            `[#1080] Failed to parse cached node in catchup for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`,
          );
          return null;
        }
      })
      .filter(Boolean);
    const catchupEdges = rawEdges
      .map(e => {
        try {
          return JSON.parse(e) as unknown;
        } catch (err) {
          this.logger.warn(
            `[#1080] Failed to parse cached edge in catchup for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`,
          );
          return null;
        }
      })
      .filter(Boolean);
    const currentSeq = parseInt(currentSeqStr ?? '0', 10);

    this.logger.debug(
      `[#950] Catchup for task ${taskId}: ${catchupNodes.length} nodes, ${catchupEdges.length} edges, seq=${currentSeq}`,
    );

    return {
      taskId,
      type: GenerationEventType.CATCHUP,
      data: { catchupNodes, catchupEdges } as unknown as Partial<GenerationTask>,
      timestamp: new Date(),
      seq: currentSeq,
    };
  }

  /**
   * Emit SSE event for node creation (frontend-compatible).
   * #950: Atomically increments the task sequence counter and appends the node
   * to a Redis list so it can be replayed as a catchup event on reconnect.
   */
  async emitNodeEvent(taskId: string, node: unknown): Promise<void> {
    const redis = this.redisService.getClient();
    const seqKey = `${STREAM_SEQ_KEY_PREFIX}${taskId}`;
    const nodesKey = `${STREAMED_NODES_KEY_PREFIX}${taskId}`;

    const results = await redis
      .multi()
      .incr(seqKey)
      .rpush(nodesKey, JSON.stringify(node))
      .expire(seqKey, TASK_EXPIRY_SECONDS)
      .expire(nodesKey, TASK_EXPIRY_SECONDS)
      .exec();

    const seq = (results?.[0]?.[1] as number) ?? 0;

    const event: GenerationEvent = {
      taskId,
      type: GenerationEventType.NODE_CREATED,
      data: { node } as unknown as Partial<GenerationTask>,
      timestamp: new Date(),
      seq,
    };

    // #1079: publish with one retry; fall back to in-process emit on failure
    void this.publishWithRetry(JSON.stringify(event), () => {
      this.eventSubject.next(event);
    });
  }

  /**
   * Emit SSE event for edge creation (frontend-compatible).
   * #950: Atomically increments the task sequence counter and appends the edge
   * to a Redis list so it can be replayed as a catchup event on reconnect.
   */
  async emitEdgeEvent(taskId: string, edge: unknown): Promise<void> {
    // #1161: log raw edge shape before Redis publish to trace FE schema mismatch
    this.logger.debug(`[SSE-WIRE] emitEdgeEvent raw: ${JSON.stringify(edge)}`);
    const redis = this.redisService.getClient();
    const seqKey = `${STREAM_SEQ_KEY_PREFIX}${taskId}`;
    const edgesKey = `${STREAMED_EDGES_KEY_PREFIX}${taskId}`;

    const results = await redis
      .multi()
      .incr(seqKey)
      .rpush(edgesKey, JSON.stringify(edge))
      .expire(seqKey, TASK_EXPIRY_SECONDS)
      .expire(edgesKey, TASK_EXPIRY_SECONDS)
      .exec();

    const seq = (results?.[0]?.[1] as number) ?? 0;

    const event: GenerationEvent = {
      taskId,
      type: GenerationEventType.EDGE_CREATED,
      data: { edge } as unknown as Partial<GenerationTask>,
      timestamp: new Date(),
      seq,
    };

    // #1079: publish with one retry; fall back to in-process emit on failure
    void this.publishWithRetry(JSON.stringify(event), () => {
      this.eventSubject.next(event);
    });
  }

  /**
   * Complete task with generated nodes and edges
   */
  async completeTaskWithResults(
    taskId: string,
    nodes: unknown[],
    edges: unknown[],
    creditsUsed: number,
    canvasId?: string,
  ): Promise<GenerationTask> {
    const task = await this.getTask(taskId);
    if (!task) {
      throw new NotFoundException(`Generation task not found: ${taskId}`);
    }

    if (task.status === GenerationTaskStatus.COMPLETED) {
      return task;
    }

    if (canvasId) {
      // Keep persisted IDs/positions and SSE results identical across retries.
      for (let attempt = 0; attempt < 3; attempt++) {
        const canvas = await this.canvasService.findOne(canvasId, task.userId);
        const persistable = this.buildPersistableGeneratedElements(
          canvas.nodes ?? [],
          canvas.edges ?? [],
          nodes,
          edges,
          taskId,
        );
        const nodeIds = new Set(persistable.nodes.map(node => node.id));
        const edgeIds = new Set(persistable.edges.map(edge => edge.id));
        const updateDto = {
          nodes: [
            ...(canvas.nodes ?? []).filter(node => !nodeIds.has(node.id)),
            ...persistable.nodes,
          ],
          edges: [
            ...(canvas.edges ?? []).filter(edge => !edgeIds.has(edge.id)),
            ...persistable.edges,
          ],
        } as unknown as Parameters<CanvasService['update']>[2];

        try {
          await this.canvasService.update(canvasId, task.userId, updateDto, canvas.version);
          nodes = persistable.nodes;
          edges = persistable.edges;
          break;
        } catch (error) {
          if (!(error instanceof ConflictException) || attempt === 2) throw error;
        }
      }
    }

    const updatedTask: GenerationTask = {
      ...task,
      status: GenerationTaskStatus.COMPLETED,
      result: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        canvasId,
      },
      creditsUsed,
      completedAt: new Date(),
      progress: {
        percentage: 100,
        currentStep: 'Completed',
        totalSteps: 4,
        currentStepNumber: 4,
      },
      // Persist nodes/edges in Redis so late SSE subscribers (who connect after completion)
      // can receive the full result via initialState$ without losing generated content.
      generatedNodes: nodes,
      generatedEdges: edges,
    };

    // Store updated task (includes generatedNodes/generatedEdges for late subscribers)
    const redis = this.redisService.getClient();
    const taskKey = `${TASK_KEY_PREFIX}${taskId}`;
    await redis.set(taskKey, JSON.stringify(updatedTask), 'EX', TASK_EXPIRY_SECONDS);

    // Emit completion event with nodes/edges via Redis Pub/Sub (cross-pod aware)
    this.emitEvent(
      taskId,
      GenerationEventType.COMPLETED,
      updatedTask as unknown as Partial<GenerationTask>,
    );

    this.logger.log(
      `Completed task ${taskId} with ${nodes.length} nodes and ${edges.length} edges`,
    );

    return updatedTask;
  }

  private buildPersistableGeneratedElements(
    existingNodes: CanvasNode[],
    existingEdges: CanvasEdge[],
    nodes: unknown[],
    edges: unknown[],
    taskId: string,
  ): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
    const nodeIdMap = new Map<string, string>();
    const previousNodes = new Map(existingNodes.map(node => [node.id, node]));
    const previousEdges = new Map(existingEdges.map(edge => [edge.id, edge]));
    const prefix = `ai-persisted-${taskId}-`;
    const otherNodes = existingNodes.filter(node => !node.id.startsWith(prefix));
    const minX = nodes.length ? Math.min(...(nodes as CanvasNode[]).map(node => node.x)) : 0;
    const offsetX = otherNodes.length
      ? Math.max(...otherNodes.map(node => node.x + node.width)) + 80 - minX
      : 0;

    const persistableNodes = (nodes as CanvasNode[]).map(node => {
      if (nodeIdMap.has(node.id)) {
        throw new BadRequestException('AI response contains duplicate node IDs');
      }
      const id = `${prefix}${node.id}`;
      nodeIdMap.set(node.id, id);
      return previousNodes.get(id) ?? { ...node, id, x: node.x + offsetX };
    });
    const seenEdges = new Set<string>();
    const persistableEdges = (edges as CanvasEdge[]).map(edge => {
      if (seenEdges.has(edge.id) || !nodeIdMap.has(edge.fromNode) || !nodeIdMap.has(edge.toNode)) {
        throw new BadRequestException('AI response contains duplicate or dangling edges');
      }
      seenEdges.add(edge.id);
      const id = `${prefix}${edge.id}`;
      return (
        previousEdges.get(id) ?? {
          ...edge,
          id,
          fromNode: nodeIdMap.get(edge.fromNode)!,
          toNode: nodeIdMap.get(edge.toNode)!,
        }
      );
    });
    return { nodes: persistableNodes, edges: persistableEdges };
  }

  /**
   * Abort the ongoing generation for a task and remove the controller from the map.
   * Called by the controller's cancelGeneration endpoint.
   */
  abortTask(taskId: string): void {
    const controller = taskAbortControllers.get(taskId);
    if (controller) {
      controller.abort();
      taskAbortControllers.delete(taskId);
    }
  }

  /**
   * Process a generation task asynchronously using the AI service.
   *
   * Moved from AiController to keep all generation orchestration in one place.
   * The controller calls `this.generationTaskService.processAsync(taskId)`.
   */
  async processAsync(taskId: string): Promise<void> {
    const abortController = new AbortController();
    taskAbortControllers.set(taskId, abortController);

    try {
      await this.startTask(taskId);

      const task = await this.getTask(taskId);
      if (!task) {
        taskAbortControllers.delete(taskId);
        return;
      }

      // The provider selected with a user key must not silently fall back.
      let byokApiKey: string | undefined;
      if (task.request.provider) {
        const decrypted = await this.userAiKeyService.getDecryptedKey(
          task.userId, task.request.provider as AiProvider,
        );
        if (!decrypted) throw new Error('No active user key for the selected AI provider');
        byokApiKey = decrypted;
      }

      const request: GenerateCanvasRequest = {
        prompt: task.request.prompt,
        diagramType: task.request.diagramType,
        style: task.request.style,
        maxNodes: task.request.maxNodes,
        language: task.request.language,
        canvasId: task.request.canvasId,
        applyLayout: true,
        signal: abortController.signal,
        estimatedCredits: task.estimatedCredits,
        provider: task.request.provider,
        model: task.request.model,
        byokApiKey,
      };

      const generatedNodes: unknown[] = [];
      const generatedEdges: unknown[] = [];
      const maxNodes = task.request.maxNodes || 30;
      let detectedTypeFromStream: string | undefined;

      // #1184: Sequence 2-pass expansion for short prompts
      if (
        this.promptBuilder.needsSequence2Pass(request.prompt, request.diagramType) &&
        this.claudeProvider.isAvailable
      ) {
        this.logger.log(
          `[task:${taskId}] #1184 sequence 2-pass triggered (prompt length=${request.prompt.length})`,
        );
        await this.updateProgress(taskId, 5, 'Analyzing sequence structure...', 1, 5);

        try {
          const preAnalysisPrompt = this.promptBuilder.buildSequencePreAnalysis(
            request.prompt,
            request.language,
          );
          const analysisRaw = await this.claudeProvider.callStructured(
            preAnalysisPrompt,
            512,
            abortController.signal,
          );

          if (analysisRaw) {
            // Validate: must parse as JSON with actors array
            try {
              const analysis = JSON.parse(analysisRaw);
              if (Array.isArray(analysis.actors) && analysis.actors.length >= 2) {
                // #1184 Step 4: Filter action-verb actors
                const actionVerbs = [
                  'validate',
                  'generate',
                  'send',
                  'receive',
                  'check',
                  'create',
                  'process',
                  'return',
                  'query',
                  'lookup',
                ];
                const cleanActors = analysis.actors.filter((a: { name?: string }) => {
                  const name = (a.name ?? '').trim().toLowerCase();
                  return name && !actionVerbs.some(v => name.startsWith(v));
                });

                if (cleanActors.length >= 2) {
                  analysis.actors = cleanActors;
                  const enhancedPrompt = this.promptBuilder.buildSequenceFromAnalysis(
                    request.prompt,
                    JSON.stringify(analysis, null, 2),
                  );
                  request.prompt = enhancedPrompt;
                  this.logger.log(
                    `[task:${taskId}] #1184 pass-1 success: ${cleanActors.length} actors, ${analysis.messages?.length ?? 0} messages`,
                  );
                } else {
                  this.logger.warn(
                    `[task:${taskId}] #1184 pass-1 actors filtered to <2 — using original prompt`,
                  );
                }
              } else {
                this.logger.warn(
                  `[task:${taskId}] #1184 pass-1 invalid structure — using original prompt`,
                );
              }
            } catch {
              this.logger.warn(
                `[task:${taskId}] #1184 pass-1 JSON parse failed — using original prompt`,
              );
            }
          }
        } catch (err) {
          this.logger.warn(`[task:${taskId}] #1184 pass-1 failed — using original prompt: ${err}`);
        }
      }

      await this.updateProgress(taskId, 10, 'Generating with AI...', 1, 4);

      for await (const chunk of this.aiService.generateCanvas(task.userId, request)) {
        const currentTask = await this.getTask(taskId);
        if (currentTask?.status === GenerationTaskStatus.CANCELLED) {
          return;
        }

        switch (chunk.type) {
          case GenerateChunkType.NODE: {
            const nodeData = (chunk.data as NodeChunkData).node;
            generatedNodes.push(nodeData);
            await this.emitNodeEvent(taskId, nodeData);
            const nodeProgress = Math.min(
              80,
              20 + Math.floor((generatedNodes.length / maxNodes) * 60),
            );
            await this.updateProgress(
              taskId,
              nodeProgress,
              `Creating nodes (${generatedNodes.length})...`,
              2,
              4,
            );
            break;
          }

          case GenerateChunkType.EDGE: {
            const edgeData = (chunk.data as EdgeChunkData).edge;
            generatedEdges.push(edgeData);
            await this.emitEdgeEvent(taskId, edgeData);
            await this.updateProgress(
              taskId,
              85,
              `Creating connections (${generatedEdges.length})...`,
              3,
              4,
            );
            break;
          }

          case GenerateChunkType.PROGRESS:
            if (
              typeof chunk.data === 'object' &&
              chunk.data !== null &&
              'current' in chunk.data &&
              'total' in chunk.data &&
              'message' in chunk.data &&
              typeof chunk.data.current === 'number' &&
              typeof chunk.data.total === 'number' &&
              typeof chunk.data.message === 'string'
            ) {
              const percentage = Math.floor((chunk.data.current / chunk.data.total) * 100);
              await this.updateProgress(
                taskId,
                percentage,
                chunk.data.message,
                Math.ceil(percentage / 25),
                4,
              );
            }
            break;

          case GenerateChunkType.COMPLETE:
            if (
              typeof chunk.data === 'object' &&
              chunk.data !== null &&
              'detectedType' in chunk.data &&
              typeof (chunk.data as { detectedType?: unknown }).detectedType === 'string'
            ) {
              detectedTypeFromStream = (chunk.data as { detectedType: string }).detectedType;
            }
            break;

          case GenerateChunkType.ERROR: {
            const errorMessage =
              typeof chunk.data === 'object' &&
              chunk.data !== null &&
              'message' in chunk.data &&
              typeof chunk.data.message === 'string'
                ? chunk.data.message
                : 'Unknown error';
            throw new BusinessException(ErrorCode.AI_GENERATION_ERROR, errorMessage, 500);
          }
        }
      }

      // Apply layout to collected nodes.
      // For AUTO mode, use AI-detected type; fall back to FLOWCHART if not provided.
      const effectiveDiagramType =
        task.request.diagramType === DiagramType.AUTO
          ? ((detectedTypeFromStream as DiagramType | undefined) ?? DiagramType.FLOWCHART)
          : task.request.diagramType;

      if (generatedNodes.length > 0) {
        try {
          const layoutResult = this.layoutService.applyLayoutForDiagramType(
            generatedNodes as CanvasNode[],
            generatedEdges as CanvasEdge[],
            effectiveDiagramType,
          );
          generatedNodes.length = 0;
          generatedNodes.push(...layoutResult.nodes);
          generatedEdges.length = 0;
          generatedEdges.push(...layoutResult.edges);
        } catch (layoutError) {
          this.logger.warn(
            `Layout failed, using original positions: ${layoutError instanceof Error ? layoutError.message : 'Unknown error'}`,
          );
        }
      }

      await this.updateProgress(taskId, 95, 'Finalizing...', 4, 4);

      await this.completeTaskWithResults(
        taskId,
        generatedNodes,
        generatedEdges,
        task.estimatedCredits,
        task.request.canvasId,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'AbortError' ||
          error.name === 'APIUserAbortError' ||
          error.message.toLowerCase().includes('request was aborted') ||
          error.message.toLowerCase().includes('abort'))
      ) {
        // Task was cancelled or client disconnected — status already updated by cancelTask
        this.logger.log(`[task:${taskId}] generation aborted: ${error.message}`);
        return;
      }

      await this.failTask(taskId, {
        code: 'GENERATION_FAILED',
        message: error instanceof Error ? error.message : 'AI generation failed',
      });
    } finally {
      taskAbortControllers.delete(taskId);
    }
  }

  /**
   * #1079: Publish to Redis Pub/Sub with one automatic retry on transient failure.
   * Falls back to the provided callback if all attempts fail.
   */
  private async publishWithRetry(payload: string, fallback: () => void): Promise<void> {
    const MAX_RETRIES = 1;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        await this.redisService.getClient().publish(AI_EVENTS_CHANNEL, payload);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt < MAX_RETRIES) {
          this.logger.warn(
            `Redis publish failed (attempt ${attempt + 1}/${MAX_RETRIES + 1}), retrying: ${msg}`,
          );
        } else {
          this.logger.error(
            `Redis publish failed after ${MAX_RETRIES + 1} attempts, falling back: ${msg}`,
          );
          fallback();
        }
      }
    }
  }

  /**
   * Emit a generation event via Redis Pub/Sub (cross-pod propagation).
   * All pods subscribe to the channel and relay events to their local eventSubject.
   * Falls back to direct local emit if Redis publish fails.
   */
  private emitEvent(
    taskId: string,
    type: GenerationEventType,
    data: Partial<GenerationTask>,
  ): void {
    const event: GenerationEvent = {
      taskId,
      type,
      data,
      timestamp: new Date(),
    };

    // Publish to Redis Pub/Sub for cross-pod propagation with retry (#1079)
    void this.publishWithRetry(JSON.stringify(event), () => {
      this.eventSubject.next(event);
    });
  }

  /**
   * Clean up completed/failed tasks older than specified hours
   * This should be called periodically via a cron job
   */
  async cleanupOldTasks(userId: string, maxAgeHours: number = 24): Promise<number> {
    const redis = this.redisService.getClient();
    const userTasksKey = `${TASK_LIST_KEY_PREFIX}${userId}`;
    const cutoff = Date.now() - maxAgeHours * 60 * 60 * 1000;

    const taskIds = await redis.lrange(userTasksKey, 0, -1);
    let cleaned = 0;

    for (const taskId of taskIds) {
      const task = await this.getTask(taskId);
      if (task) {
        const taskTime = task.completedAt?.getTime() || task.createdAt.getTime();
        if (
          taskTime < cutoff &&
          (task.status === GenerationTaskStatus.COMPLETED ||
            task.status === GenerationTaskStatus.FAILED ||
            task.status === GenerationTaskStatus.CANCELLED)
        ) {
          await redis.del(`${TASK_KEY_PREFIX}${taskId}`);
          await redis.lrem(userTasksKey, 1, taskId);
          cleaned++;
        }
      }
    }

    return cleaned;
  }
}
