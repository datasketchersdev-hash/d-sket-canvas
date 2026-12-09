import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BusinessException } from '../../../common/errors';

import { TemplateService } from '../template.service';
import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { User } from '../../../entities/user.entity';
import { Subscription } from '../../../entities/subscription.entity';
import { CacheService } from '../../../common/cache/cache.service';

describe('TemplateService', () => {
  let service: TemplateService;

  const mockUserId = 'user-123';
  const mockCanvasId = 'canvas-123';
  const mockTemplateId = 'template-123';

  const mockCanvas: Partial<Canvas> = {
    id: mockCanvasId,
    name: 'Test Canvas',
    ownerId: mockUserId,
    nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hello' }],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {} as any,
    status: CanvasStatus.ACTIVE,
    isPublic: false,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockTemplate: Partial<CanvasTemplate> = {
    id: mockTemplateId,
    name: 'Test Template',
    description: 'A test template',
    category: 'general',
    canvasData: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, settings: {} as any },
    isPublic: true,
    isOfficial: false,
    usageCount: 0,
    createdBy: mockUserId,
    tags: null,
    workspaceId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockUser: Partial<User> = {
    id: mockUserId,
    name: 'Test User',
    avatar: null,
  };

  const mockTemplateRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    findAndCount: jest.fn().mockResolvedValue([[mockTemplate], 1]),
    create: jest.fn().mockReturnValue(mockTemplate),
    save: jest.fn().mockResolvedValue(mockTemplate),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    increment: jest.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: jest.fn().mockReturnValue({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[mockTemplate], 1]),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockReturnThis(),
    }),
  };

  const mockCanvasRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockUserRepository = {
    findOne: jest.fn().mockResolvedValue(mockUser),
  };

  const mockCacheService = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    getOrSet: jest.fn().mockImplementation((_key: string, fn: () => any) => fn()),
    delByPattern: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TemplateService,
        { provide: getRepositoryToken(CanvasTemplate), useValue: mockTemplateRepository },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
        { provide: getRepositoryToken(User), useValue: mockUserRepository },
        {
          provide: getRepositoryToken(Subscription),
          useValue: {
            createQueryBuilder: jest.fn().mockReturnValue({
              leftJoinAndSelect: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              orderBy: jest.fn().mockReturnThis(),
              getOne: jest.fn().mockResolvedValue(null), // free user by default
            }),
          },
        },
        { provide: CacheService, useValue: mockCacheService },
      ],
    }).compile();

    service = module.get<TemplateService>(TemplateService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('createTemplate', () => {
    it('should create a template from canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.createTemplate(mockUserId, {
        canvasId: mockCanvasId,
        name: 'My Template',
        category: 'general',
      });

      expect(result).toBeDefined();
      expect(result.name).toBe('Test Template');
      expect(mockTemplateRepository.save).toHaveBeenCalled();
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createTemplate(mockUserId, {
          canvasId: 'nonexistent',
          name: 'Template',
          category: 'general',
        }),
      ).rejects.toThrow(BusinessException);
    });

    it('should throw BusinessException when user has no access', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: false,
      });

      await expect(
        service.createTemplate(mockUserId, {
          canvasId: mockCanvasId,
          name: 'Template',
          category: 'general',
        }),
      ).rejects.toThrow(BusinessException);
    });

    it('should allow template creation from public canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: true,
      });

      const result = await service.createTemplate(mockUserId, {
        canvasId: mockCanvasId,
        name: 'Template',
        category: 'general',
      });

      expect(result).toBeDefined();
    });
  });

  describe('getTemplates', () => {
    it('should return paginated template list', async () => {
      const result = await service.getTemplates({}, mockUserId);

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
    });
  });

  describe('getTemplate', () => {
    it('should return template by ID', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(mockTemplate);

      const result = await service.getTemplate(mockTemplateId, mockUserId);

      expect(result).toBeDefined();
      expect(result.name).toBe('Test Template');
    });

    it('should throw BusinessException when template does not exist', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(null);

      await expect(service.getTemplate('nonexistent', mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  describe('useTemplate', () => {
    it('should create a canvas from template', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(mockTemplate);
      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas });
      mockCanvasRepository.save.mockResolvedValue({ ...mockCanvas });

      const result = await service.useTemplate(mockTemplateId, mockCanvasId, mockUserId);

      expect(result).toBeDefined();
    });

    it('should throw BusinessException when template does not exist', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(null);

      await expect(service.useTemplate('nonexistent', mockCanvasId, mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  describe('updateTemplate', () => {
    it('should update template', async () => {
      mockTemplateRepository.findOne.mockResolvedValue({ ...mockTemplate });
      mockTemplateRepository.save.mockResolvedValue({ ...mockTemplate, name: 'Updated' });

      const result = await service.updateTemplate(mockTemplateId, mockUserId, {
        name: 'Updated',
      });

      expect(result).toBeDefined();
    });

    it('should throw BusinessException when template does not exist', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateTemplate('nonexistent', mockUserId, { name: 'Updated' }),
      ).rejects.toThrow(BusinessException);
    });

    it('should throw BusinessException when non-owner tries to update', async () => {
      mockTemplateRepository.findOne.mockResolvedValue({
        ...mockTemplate,
        createdBy: 'other-user',
      });

      await expect(
        service.updateTemplate(mockTemplateId, mockUserId, { name: 'Updated' }),
      ).rejects.toThrow(BusinessException);
    });
  });

  describe('deleteTemplate', () => {
    it('should delete template', async () => {
      mockTemplateRepository.findOne.mockResolvedValue({ ...mockTemplate });

      await service.deleteTemplate(mockTemplateId, mockUserId);

      expect(mockTemplateRepository.save).toHaveBeenCalled();
    });

    it('should throw BusinessException when template does not exist', async () => {
      mockTemplateRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteTemplate('nonexistent', mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });

    it('should throw BusinessException when non-owner tries to delete', async () => {
      mockTemplateRepository.findOne.mockResolvedValue({
        ...mockTemplate,
        createdBy: 'other-user',
      });

      await expect(service.deleteTemplate(mockTemplateId, mockUserId)).rejects.toThrow(
        BusinessException,
      );
    });
  });

  describe('getCategories', () => {
    it('should return template categories', async () => {
      const result = await service.getCategories(mockUserId);

      expect(result).toBeDefined();
    });
  });

  describe('incrementUsage', () => {
    it('should increment template usage count', async () => {
      await service.incrementUsage(mockTemplateId);

      expect(mockTemplateRepository.increment).toHaveBeenCalledWith(
        { id: mockTemplateId },
        'usageCount',
        1,
      );
    });
  });
});
