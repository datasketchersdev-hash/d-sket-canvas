/**
 * AiController Unit Tests — REFACTOR-TEST-001
 *
 * Coverage target: AI controller 핵심 엔드포인트
 * SSE streaming 엔드포인트는 E2E에서 커버.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, HttpStatus } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AiController } from '../ai.controller';
import { AiService } from '../ai.service';
import { GenerationTaskService } from '../services/generation-task.service';
import { CanvasSerializerService } from '../services/canvas-serializer.service';
import { CanvasReportService } from '../services/canvas-report.service';
import { ReportGenerationService } from '../services/report-generation.service';
import { CreditService } from '../../credit/credit.service';
import { PermissionService } from '../../permission/permission.service';
import { CanvasService } from '../../canvas/canvas.service';
import { SubscriptionService } from '../../subscription/subscription.service';
import { AiCostCalculator } from '../services/ai-cost-calculator.service';
import { GenerationTaskStatus, DiagramType, DiagramStyle } from '../dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AIRateLimitGuard } from '../../../common/rate-limit/rate-limit.guard';
import { AiUsageCapGuard } from '../guards/ai-usage-cap.guard';

const USER_ID = 'user-uuid-001';
const TASK_ID = '11111111-1111-1111-1111-111111111111';
const CANVAS_ID = '22222222-2222-2222-2222-222222222222';

// ─── Mock factories ─────────────────────────────────────────────────────────

const mockTask = {
  taskId: TASK_ID,
  userId: USER_ID,
  status: GenerationTaskStatus.PENDING,
  request: {
    prompt: 'test prompt',
    diagramType: DiagramType.FLOWCHART,
    style: DiagramStyle.PROFESSIONAL,
    maxNodes: 10,
    language: 'en',
  },
  progress: 0,
  result: null,
  error: null,
  creditsUsed: 0,
  createdAt: new Date('2026-01-01'),
  startedAt: null,
  completedAt: null,
};

const mockGenerationTaskService = {
  getTaskForUser: jest.fn().mockResolvedValue(mockTask),
  cancelTask: jest.fn().mockResolvedValue(undefined),
  getUserTasks: jest.fn().mockResolvedValue({ tasks: [], total: 0 }),
  createTask: jest.fn(),
  processAsync: jest.fn().mockResolvedValue(undefined),
  abortTask: jest.fn(),
};

const mockCreditService = {
  getBalance: jest.fn().mockResolvedValue(500),
  deduct: jest.fn(),
  hasEnoughCredits: jest.fn().mockResolvedValue(true),
  deductCredits: jest.fn().mockResolvedValue(undefined),
};

const mockAiService = {
  getBaseCost: jest.fn().mockReturnValue(5),
  getComplexityCost: jest.fn().mockReturnValue(3),
  getStyleCost: jest.fn().mockReturnValue(2),
  calculateEstimatedTime: jest.fn().mockReturnValue(30),
  getMonthlyUsage: jest.fn().mockResolvedValue({
    planType: 'pro',
    monthlyRequestLimit: 50,
    requestsUsedThisMonth: 20,
    requestsRemaining: 30,
    usagePercent: 40,
    isOverCap: false,
    resetDate: '2026-04-01',
    upgradeUrl: '/settings/billing',
    purchaseCreditsUrl: '/settings/credits/purchase',
  }),
  generateCanvas: jest.fn(),
};

const mockCanvasSerializerService = {
  serializeCanvas: jest.fn(),
  serialize: jest.fn().mockReturnValue({
    text: 'Serialized canvas content for testing',
    truncated: false,
    includedNodeCount: 2,
  }),
};

const mockReportGenerationService = {
  generateReport: jest.fn(),
  getReportPreview: jest.fn(),
  estimateCredits: jest.fn().mockReturnValue(5),
};

const mockPermissionService = {
  checkCanvasAccess: jest.fn().mockResolvedValue(true),
  checkCanvasPermission: jest.fn().mockResolvedValue(true),
};

const mockSubscriptionService = {
  getCurrentSubscription: jest.fn().mockResolvedValue({ plan: { type: 'pro' } }),
  getSubscription: jest.fn().mockResolvedValue({ planType: 'pro' }),
  isProPlan: jest.fn().mockResolvedValue(true),
};

const mockCostCalculator = {
  estimate: jest.fn().mockReturnValue(10),
  estimateWithBreakdown: jest.fn().mockReturnValue({
    baseCost: 5,
    complexityCost: 3,
    styleCost: 2,
    promptLengthCost: 0,
    total: 10,
  }),
  getBaseCost: jest.fn().mockReturnValue(5),
  getComplexityCost: jest.fn().mockReturnValue(3),
  getStyleCost: jest.fn().mockReturnValue(2),
  calculateEstimatedTime: jest.fn().mockReturnValue(30),
  calculateCredits: jest.fn().mockReturnValue(10),
};

const mockCanvasRepository = {
  findOne: jest.fn(),
};

const mockCanvasService = {
  findById: jest.fn((...args: unknown[]) => mockCanvasRepository.findOne(...args)),
};

// ─── Test suite ──────────────────────────────────────────────────────────────

describe('AiController', () => {
  let controller: AiController;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiController],
      providers: [
        { provide: GenerationTaskService, useValue: mockGenerationTaskService },
        { provide: CreditService, useValue: mockCreditService },
        { provide: SubscriptionService, useValue: mockSubscriptionService },
        { provide: AiService, useValue: mockAiService },
        { provide: CanvasSerializerService, useValue: mockCanvasSerializerService },
        { provide: ReportGenerationService, useValue: mockReportGenerationService },
        CanvasReportService,
        { provide: CanvasService, useValue: mockCanvasService },
        { provide: PermissionService, useValue: mockPermissionService },
        { provide: AiCostCalculator, useValue: mockCostCalculator },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AIRateLimitGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AiUsageCapGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AiController>(AiController);
  });

  // ─── initialization ────────────────────────────────────────────────────────
  describe('initialization', () => {
    it('should be defined', () => {
      expect(controller).toBeDefined();
    });

    it('generateCanvas should use AIRateLimitGuard for per-route rate limiting', () => {
      const guards = Reflect.getMetadata(GUARDS_METADATA, AiController.prototype, 'generateCanvas');
      expect(guards).toEqual(expect.arrayContaining([AIRateLimitGuard, AiUsageCapGuard]));
    });
  });

  // ─── getTemplates ──────────────────────────────────────────────────────────
  describe('getTemplates()', () => {
    it('should return a templates list', () => {
      const result = controller.getTemplates();
      expect(result).toBeDefined();
      expect(Array.isArray(result.templates)).toBe(true);
    });

    it('should return templates with required fields', () => {
      const { templates } = controller.getTemplates();
      expect(templates.length).toBeGreaterThan(0);
      const first = templates[0];
      expect(first.id).toBeDefined();
      expect(first.name).toBeDefined();
      expect(first.diagramType).toBeDefined();
    });

    it('should include at least one SOFTWARE category template', () => {
      const { templates } = controller.getTemplates();
      const software = templates.filter(t => t.category === 'software');
      expect(software.length).toBeGreaterThan(0);
    });
  });

  // ─── getMonthlyUsage ───────────────────────────────────────────────────────
  describe('getMonthlyUsage()', () => {
    it('should delegate to aiService.getMonthlyUsage', async () => {
      const result = await controller.getMonthlyUsage(USER_ID);
      expect(mockAiService.getMonthlyUsage).toHaveBeenCalledWith(USER_ID);
      expect(result).toBeDefined();
    });

    it('should return planType and usage fields', async () => {
      const result = await controller.getMonthlyUsage(USER_ID);
      expect(result.planType).toBe('pro');
      expect(result.monthlyRequestLimit).toBe(50);
      expect(result.isOverCap).toBe(false);
    });
  });

  // ─── estimateCredits ───────────────────────────────────────────────────────
  describe('estimateCredits()', () => {
    const estimateQuery = {
      diagramType: DiagramType.FLOWCHART,
      maxNodes: 30,
      style: DiagramStyle.PROFESSIONAL,
    };

    it('should return credit estimate with breakdown', async () => {
      const result = await controller.estimateCredits(estimateQuery, USER_ID);
      expect(result.estimatedCredits).toBe(10); // 5 + 3 + 2
      expect(result.breakdown.baseCost).toBe(5);
      expect(result.breakdown.complexityCost).toBe(3);
      expect(result.breakdown.styleCost).toBe(2);
      expect(result.breakdown.total).toBe(10);
    });

    it('should check user credit balance', async () => {
      await controller.estimateCredits(estimateQuery, USER_ID);
      expect(mockCreditService.getBalance).toHaveBeenCalledWith(USER_ID);
    });

    it('should indicate hasSufficientCredits correctly', async () => {
      mockCreditService.getBalance.mockResolvedValueOnce(500);
      const result = await controller.estimateCredits(estimateQuery, USER_ID);
      expect(result.currentBalance).toBe(500);
      expect(result.hasSufficientCredits).toBe(true);
      expect(result.balanceAfter).toBe(490);
    });

    it('should indicate insufficient credits when balance < cost', async () => {
      mockCreditService.getBalance.mockResolvedValueOnce(5);
      const result = await controller.estimateCredits(estimateQuery, USER_ID);
      expect(result.hasSufficientCredits).toBe(false);
    });

    it('should use 0 style cost when style not provided', async () => {
      const queryNoStyle = { diagramType: DiagramType.FLOWCHART, maxNodes: 10 };
      mockCostCalculator.estimateWithBreakdown.mockReturnValueOnce({
        baseCost: 5,
        complexityCost: 2,
        styleCost: 0,
        promptLengthCost: 0,
        total: 7,
      });
      const result = await controller.estimateCredits(queryNoStyle, USER_ID);
      expect(result.breakdown.styleCost).toBe(0);
    });
  });

  // ─── getGenerationStatus ───────────────────────────────────────────────────
  describe('getGenerationStatus()', () => {
    it('should return task status DTO', async () => {
      const result = await controller.getGenerationStatus(TASK_ID, USER_ID);
      expect(mockGenerationTaskService.getTaskForUser).toHaveBeenCalledWith(TASK_ID, USER_ID);
      expect(result.taskId).toBe(TASK_ID);
      expect(result.status).toBe(GenerationTaskStatus.PENDING);
    });

    it('should throw NotFoundException if task not found', async () => {
      mockGenerationTaskService.getTaskForUser.mockRejectedValueOnce(new NotFoundException());
      await expect(controller.getGenerationStatus(TASK_ID, USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should map request fields correctly', async () => {
      const result = await controller.getGenerationStatus(TASK_ID, USER_ID);
      expect(result.request.prompt).toBe('test prompt');
      expect(result.request.diagramType).toBe(DiagramType.FLOWCHART);
    });
  });

  // ─── cancelGeneration ──────────────────────────────────────────────────────
  describe('cancelGeneration()', () => {
    it('should call cancelTask on generation service', async () => {
      await controller.cancelGeneration(TASK_ID, USER_ID);
      expect(mockGenerationTaskService.cancelTask).toHaveBeenCalledWith(TASK_ID, USER_ID);
    });

    it('should return void (204 No Content)', async () => {
      const result = await controller.cancelGeneration(TASK_ID, USER_ID);
      expect(result).toBeUndefined();
    });

    it('should throw NotFoundException if task not found', async () => {
      mockGenerationTaskService.cancelTask.mockRejectedValueOnce(new NotFoundException());
      await expect(controller.cancelGeneration(TASK_ID, USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ─── getHistory ────────────────────────────────────────────────────────────
  describe('getHistory()', () => {
    it('should return empty history when no tasks', async () => {
      const result = await controller.getHistory(USER_ID, { page: 1, limit: 20 } as any);
      expect(result.items).toHaveLength(0);
      expect(result.totalGenerations).toBe(0);
      expect(result.totalCreditsUsed).toBe(0);
    });

    it('should call getUserTasks with correct pagination', async () => {
      await controller.getHistory(USER_ID, { page: 2, limit: 10 } as any);
      expect(mockGenerationTaskService.getUserTasks).toHaveBeenCalledWith(
        USER_ID,
        10,
        10, // offset = (2-1) * 10
      );
    });

    it('should include pagination meta', async () => {
      const result = await controller.getHistory(USER_ID, { page: 1, limit: 20 } as any);
      expect(result.meta).toBeDefined();
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(20);
    });

    it('should filter by status when provided', async () => {
      const completedTask = {
        ...mockTask,
        status: GenerationTaskStatus.COMPLETED,
        creditsUsed: 5,
      };
      const pendingTask = {
        ...mockTask,
        taskId: 'other-id',
        status: GenerationTaskStatus.PENDING,
        creditsUsed: 0,
      };
      mockGenerationTaskService.getUserTasks.mockResolvedValueOnce({
        tasks: [completedTask, pendingTask],
        total: 2,
      });

      const result = await controller.getHistory(USER_ID, {
        page: 1,
        limit: 20,
        status: GenerationTaskStatus.COMPLETED,
      } as any);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].status).toBe(GenerationTaskStatus.COMPLETED);
    });

    it('should calculate total credits used across filtered tasks', async () => {
      const task1 = { ...mockTask, creditsUsed: 10 };
      const task2 = { ...mockTask, taskId: 'task2', creditsUsed: 15 };
      mockGenerationTaskService.getUserTasks.mockResolvedValueOnce({
        tasks: [task1, task2],
        total: 2,
      });

      const result = await controller.getHistory(USER_ID, {} as any);
      expect(result.totalCreditsUsed).toBe(25);
    });

    it('should use default page=1 limit=20 when not provided', async () => {
      await controller.getHistory(USER_ID, {} as any);
      expect(mockGenerationTaskService.getUserTasks).toHaveBeenCalledWith(
        USER_ID,
        20,
        0, // offset = (1-1) * 20
      );
    });
  });

  // ─── generateCanvas() ─────────────────────────────────────────────────────
  describe('generateCanvas()', () => {
    const dto = {
      prompt: 'test flowchart',
      diagramType: DiagramType.FLOWCHART,
      style: DiagramStyle.PROFESSIONAL,
      maxNodes: 10,
    } as any;

    beforeEach(() => {
      mockGenerationTaskService.createTask.mockResolvedValue({
        ...mockTask,
        status: GenerationTaskStatus.PENDING,
      });
    });

    it('should return taskId and streamUrl on success', async () => {
      const result = await controller.generateCanvas(USER_ID, dto);
      expect(result.taskId).toBe(TASK_ID);
      expect(result.streamUrl).toContain('/stream');
      expect(result.status).toBe(GenerationTaskStatus.PENDING);
    });

    it('should calculate estimatedCredits as baseCost+complexityCost+styleCost', async () => {
      // mocks: getBaseCost=5, getComplexityCost=3, getStyleCost=2 → 10
      const result = await controller.generateCanvas(USER_ID, dto);
      expect(result.estimatedCredits).toBe(10);
    });

    it('should throw 402 PaymentRequired when insufficient credits', async () => {
      mockCreditService.hasEnoughCredits.mockResolvedValueOnce(false);
      mockCreditService.getBalance.mockResolvedValueOnce(2);

      await expect(controller.generateCanvas(USER_ID, dto)).rejects.toMatchObject({
        status: HttpStatus.PAYMENT_REQUIRED,
      });
    });

    it('should call createTask with userId, dto, and estimated credits', async () => {
      await controller.generateCanvas(USER_ID, dto);
      expect(mockGenerationTaskService.createTask).toHaveBeenCalledWith(USER_ID, dto, 10);
    });

    it('should include estimatedTimeSeconds from aiService', async () => {
      const result = await controller.generateCanvas(USER_ID, dto);
      expect(result.estimatedTimeSeconds).toBe(30);
    });
  });

  // ─── generateCanvasReport() ────────────────────────────────────────────────
  describe('generateCanvasReport()', () => {
    const mockCanvas = {
      id: CANVAS_ID,
      ownerId: USER_ID,
      isPublic: false,
      nodes: [
        { id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 50, text: 'Node A' },
        { id: 'n2', type: 'text', x: 300, y: 0, width: 200, height: 50, text: 'Node B' },
      ],
      edges: [],
    };
    const reportDto = { outputType: 'summary', language: 'ko' } as any;

    beforeEach(() => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockReportGenerationService.generateReport.mockResolvedValue({
        content: '보고서 내용',
        creditsUsed: 3,
        inputTokens: 120,
        outputTokens: 250,
        durationMs: 1800,
      });
    });

    it('should return report content and metadata on success', async () => {
      const result = await controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID);
      expect(result.content).toBe('보고서 내용');
      expect(result.creditsUsed).toBe(3);
      expect(result.metadata).toMatchObject({ nodeCount: 2, edgeCount: 0, outputType: 'summary' });
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        controller.generateCanvasReport('nonexistent', reportDto, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user has no permission', async () => {
      const foreignCanvas = { ...mockCanvas, ownerId: 'other-user', isPublic: false };
      mockCanvasRepository.findOne.mockResolvedValueOnce(foreignCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValueOnce(false);
      await expect(
        controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });

    it('should throw BadRequestException when canvas has no nodes', async () => {
      mockCanvasRepository.findOne.mockResolvedValueOnce({ ...mockCanvas, nodes: [] });
      await expect(
        controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID),
      ).rejects.toThrow(); // BusinessException for CANVAS_EMPTY
    });

    it('should throw 402 when credits are insufficient', async () => {
      mockCreditService.hasEnoughCredits.mockResolvedValueOnce(false);
      mockCreditService.getBalance.mockResolvedValueOnce(0);
      await expect(
        controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID),
      ).rejects.toMatchObject({ status: HttpStatus.PAYMENT_REQUIRED });
    });

    it('should call deductCredits after successful report generation', async () => {
      await controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID);
      expect(mockCreditService.deductCredits).toHaveBeenCalledWith(
        USER_ID,
        3,
        'AI 보고서 생성',
        expect.objectContaining({ source: 'canvas_report', canvasId: CANVAS_ID }),
      );
    });

    it('should include serializedCanvas and truncated flag in response', async () => {
      const result = await controller.generateCanvasReport(CANVAS_ID, reportDto, USER_ID);
      expect(result.serializedCanvas).toBe('Serialized canvas content for testing');
      expect(result.truncated).toBe(false);
    });
  });

  // ─── getCanvasReportPreview() ──────────────────────────────────────────────
  describe('getCanvasReportPreview()', () => {
    const mockCanvas = {
      id: CANVAS_ID,
      ownerId: USER_ID,
      isPublic: false,
      nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 50, text: 'A' }],
      edges: [],
    };

    beforeEach(() => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
    });

    it('should return preview without calling reportGenerationService.generateReport', async () => {
      const result = await controller.getCanvasReportPreview(
        CANVAS_ID,
        { outputType: 'summary' } as any,
        USER_ID,
      );
      expect(result).toHaveProperty('serializedCanvas');
      expect(result).toHaveProperty('estimatedCredits');
      expect(mockReportGenerationService.generateReport).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        controller.getCanvasReportPreview(CANVAS_ID, {} as any, USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user has no permission', async () => {
      const foreignCanvas = { ...mockCanvas, ownerId: 'stranger', isPublic: false };
      mockCanvasRepository.findOne.mockResolvedValueOnce(foreignCanvas);
      mockPermissionService.checkCanvasPermission.mockResolvedValueOnce(false);
      await expect(
        controller.getCanvasReportPreview(CANVAS_ID, {} as any, USER_ID),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });

    it('should return nodeCount and edgeCount from canvas', async () => {
      const result = await controller.getCanvasReportPreview(
        CANVAS_ID,
        { outputType: 'summary' } as any,
        USER_ID,
      );
      expect(result.nodeCount).toBe(1);
      expect(result.edgeCount).toBe(0);
    });
  });
});
