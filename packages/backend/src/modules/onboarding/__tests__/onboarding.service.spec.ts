import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { OnboardingService } from '../onboarding.service';
import { User } from '../../../entities/user.entity';
import { Canvas } from '../../../entities/canvas.entity';
import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { WorkspaceService } from '../../workspace/workspace.service';

const mockUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'user-1',
    hasCompletedOnboarding: false,
    preferences: { onboarding: {} },
    ...overrides,
  }) as User;

const mockUserRepo = {
  findOne: jest.fn(),
  query: jest.fn(),
  createQueryBuilder: jest.fn(),
};

const mockCanvasRepo = {
  findOne: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
};

const mockTemplateRepo = {
  createQueryBuilder: jest.fn(),
};

const mockWorkspaceService = {
  getOrCreateDefaultWorkspace: jest.fn().mockResolvedValue({ id: 'ws-1' }),
};

describe('OnboardingService', () => {
  let service: OnboardingService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OnboardingService,
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: getRepositoryToken(CanvasTemplate), useValue: mockTemplateRepo },
        { provide: WorkspaceService, useValue: mockWorkspaceService },
      ],
    }).compile();

    service = module.get<OnboardingService>(OnboardingService);
  });

  // ── getStatus ────────────────────────────────────────────────────────────────

  describe('getStatus', () => {
    it('returns hasCompletedOnboarding=false and all steps false for brand-new user', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser());

      const result = await service.getStatus('user-1');

      expect(result.hasCompletedOnboarding).toBe(false);
      expect(result.steps).toEqual({
        workspaceCreated: false,
        firstCanvasCreated: false,
        tutorialCompleted: false,
      });
    });

    it('reflects completed steps stored in preferences', async () => {
      mockUserRepo.findOne.mockResolvedValue(
        mockUser({
          hasCompletedOnboarding: false,
          preferences: {
            onboarding: { workspaceCreated: true, firstCanvasCreated: true },
          },
        }),
      );

      const result = await service.getStatus('user-1');

      expect(result.steps.workspaceCreated).toBe(true);
      expect(result.steps.firstCanvasCreated).toBe(true);
      expect(result.steps.tutorialCompleted).toBe(false);
    });

    it('throws NotFoundException when user does not exist', async () => {
      mockUserRepo.findOne.mockResolvedValue(null);
      await expect(service.getStatus('unknown')).rejects.toThrow(NotFoundException);
    });
  });

  // ── completeOnboarding ───────────────────────────────────────────────────────

  describe('completeOnboarding', () => {
    it('calls markCompleted query for existing user', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser());
      mockUserRepo.query.mockResolvedValue([]);

      await service.completeOnboarding('user-1');

      expect(mockUserRepo.query).toHaveBeenCalledWith(
        expect.stringContaining('"hasCompletedOnboarding" = true'),
        expect.any(Array),
      );
    });

    it('throws NotFoundException when user does not exist', async () => {
      mockUserRepo.findOne.mockResolvedValue(null);
      await expect(service.completeOnboarding('unknown')).rejects.toThrow(NotFoundException);
    });
  });

  // ── completeStep ─────────────────────────────────────────────────────────────

  describe('completeStep', () => {
    it('marks step and returns updated status', async () => {
      mockUserRepo.findOne.mockResolvedValue(mockUser());
      mockUserRepo.query.mockResolvedValue([]);

      const result = await service.completeStep('user-1', { step: 'tutorialCompleted' });

      expect(mockUserRepo.query).toHaveBeenCalledWith(
        expect.stringContaining('COALESCE'),
        expect.arrayContaining([JSON.stringify({ tutorialCompleted: true })]),
      );
      expect(result).toBeDefined();
    });

    it('auto-completes onboarding when all steps are done', async () => {
      // getStatus (called after setSteps) reads all three steps as true from DB
      mockUserRepo.findOne.mockResolvedValue(
        mockUser({
          preferences: {
            onboarding: {
              workspaceCreated: true,
              firstCanvasCreated: true,
              tutorialCompleted: true,
            },
          },
        }),
      );
      mockUserRepo.query.mockResolvedValue([]);

      const result = await service.completeStep('user-1', { step: 'tutorialCompleted' });

      // query called twice: once for setSteps, once for markCompleted
      expect(mockUserRepo.query).toHaveBeenCalledTimes(2);
      expect(result.hasCompletedOnboarding).toBe(true);
    });
  });

  // ── onUserRegistered ─────────────────────────────────────────────────────────

  describe('onUserRegistered', () => {
    it('creates workspace + welcome canvas and sets steps', async () => {
      mockCanvasRepo.create.mockReturnValue({ id: 'canvas-1' });
      mockCanvasRepo.save.mockResolvedValue({ id: 'canvas-1' });
      mockUserRepo.query.mockResolvedValue([]);

      await service.onUserRegistered({ userId: 'user-1' });

      expect(mockWorkspaceService.getOrCreateDefaultWorkspace).toHaveBeenCalledWith('user-1');
      expect(mockCanvasRepo.save).toHaveBeenCalled();
      expect(mockUserRepo.query).toHaveBeenCalledWith(
        expect.stringContaining('COALESCE'),
        expect.arrayContaining([
          JSON.stringify({ workspaceCreated: true, firstCanvasCreated: true }),
        ]),
      );
    });

    it('swallows errors so registration is never broken', async () => {
      mockWorkspaceService.getOrCreateDefaultWorkspace.mockRejectedValueOnce(
        new Error('DB failure'),
      );

      await expect(service.onUserRegistered({ userId: 'user-1' })).resolves.not.toThrow();
    });
  });

  // ── getRecommendedTemplates ───────────────────────────────────────────────────

  describe('getRecommendedTemplates', () => {
    it('returns mapped templates from repository', async () => {
      const qbMock = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 't1',
            name: 'Flowchart Starter',
            description: 'A basic flowchart',
            category: 'flowchart',
            thumbnailUrl: null,
            isOfficial: true,
            usageCount: 100,
            tags: ['flowchart'],
          },
        ]),
      };
      mockTemplateRepo.createQueryBuilder.mockReturnValue(qbMock);

      const result = await service.getRecommendedTemplates();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('t1');
      expect(result[0].isOfficial).toBe(true);
    });
  });

  // ── ensureWelcomeCanvas ───────────────────────────────────────────────────────

  describe('ensureWelcomeCanvas', () => {
    it('returns existing canvas without re-creating', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ id: 'existing-canvas' });

      const result = await service.ensureWelcomeCanvas('user-1');

      expect(result.canvasId).toBe('existing-canvas');
      expect(mockCanvasRepo.save).not.toHaveBeenCalled();
    });

    it('creates canvas when none exists', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);
      mockCanvasRepo.create.mockReturnValue({ id: 'new-canvas' });
      mockCanvasRepo.save.mockResolvedValue({ id: 'new-canvas' });
      mockUserRepo.query.mockResolvedValue([]);

      const result = await service.ensureWelcomeCanvas('user-1');

      expect(result.canvasId).toBe('new-canvas');
      expect(mockCanvasRepo.save).toHaveBeenCalledTimes(1);
    });
  });
});
