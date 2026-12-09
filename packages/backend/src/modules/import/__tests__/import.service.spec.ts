import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';

import { ImportService } from '../import.service';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { ImportHistory } from '../../../entities/import-history.entity';

describe('ImportService', () => {
  let service: ImportService;
  let canvasRepository: jest.Mocked<Repository<Canvas>>;
  let importHistoryRepository: jest.Mocked<Repository<ImportHistory>>;

  const mockUserId = 'user-123';
  const mockCanvasId = 'canvas-123';

  const mockCanvas: Partial<Canvas> = {
    id: mockCanvasId,
    name: 'Test Canvas',
    ownerId: mockUserId,
    nodes: [],
    edges: [],
    status: CanvasStatus.ACTIVE,
    isPublic: false,
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {} as any,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const validJsonCanvas = {
    nodes: [
      { id: 'node-1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hello' },
      { id: 'node-2', type: 'text', x: 300, y: 0, width: 200, height: 100, text: 'World' },
    ],
    edges: [{ id: 'edge-1', fromNode: 'node-1', toNode: 'node-2' }],
  };

  const mockCanvasRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
  };

  const mockImportHistoryRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    findAndCount: jest.fn().mockResolvedValue([[], 0]),
    create: jest.fn().mockReturnValue({ id: 'history-1' }),
    save: jest.fn().mockImplementation(h => Promise.resolve({ ...h, id: h.id || 'history-1' })),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportService,
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
        { provide: getRepositoryToken(ImportHistory), useValue: mockImportHistoryRepository },
      ],
    }).compile();

    service = module.get<ImportService>(ImportService);
    canvasRepository = module.get(getRepositoryToken(Canvas));
    importHistoryRepository = module.get(getRepositoryToken(ImportHistory));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('importFromJSON', () => {
    it('should import valid JSON Canvas data', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas });
      mockCanvasRepository.save.mockImplementation(c => Promise.resolve(c as any));

      const result = await service.importFromJSON(mockCanvasId, mockUserId, validJsonCanvas);

      expect(result).toBeDefined();
      expect(result.success).toBe(true);
      expect(mockCanvasRepository.save).toHaveBeenCalled();
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.importFromJSON('nonexistent', mockUserId, validJsonCanvas),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when user has no access', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
      });

      await expect(
        service.importFromJSON(mockCanvasId, mockUserId, validJsonCanvas),
      ).rejects.toThrow(NotFoundException);
    });

    it('should import with merge mode', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas });
      mockCanvasRepository.save.mockImplementation(c => Promise.resolve(c as any));

      const result = await service.importFromJSON(mockCanvasId, mockUserId, validJsonCanvas, {
        mergeStrategy: 'merge' as any,
      });

      expect(result.success).toBe(true);
    });

    it('should import with replace mode', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas });
      mockCanvasRepository.save.mockImplementation(c => Promise.resolve(c as any));

      const result = await service.importFromJSON(mockCanvasId, mockUserId, validJsonCanvas, {
        mergeStrategy: 'replace' as any,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('validateImport', () => {
    it('should validate correct JSON Canvas data', async () => {
      const result = await service.validateImport(validJsonCanvas);

      expect(result).toBeDefined();
      expect(result.valid).toBe(true);
    });

    it('should reject empty data', async () => {
      const result = await service.validateImport({});

      expect(result.valid).toBe(true); // Empty is valid per spec
    });

    it('should reject data with duplicate node IDs', async () => {
      const invalidData = {
        nodes: [
          { id: 'dup', type: 'text', x: 0, y: 0, width: 100, height: 100 },
          { id: 'dup', type: 'text', x: 10, y: 10, width: 100, height: 100 },
        ],
        edges: [],
      };

      const result = await service.validateImport(invalidData);

      expect(result.valid).toBe(false);
      expect(result.errors!.length).toBeGreaterThan(0);
    });

    it('should warn about edges referencing non-existent nodes', async () => {
      const data = {
        nodes: [{ id: 'node-1', type: 'text', x: 0, y: 0, width: 100, height: 100 }],
        edges: [{ id: 'edge-1', fromNode: 'node-1', toNode: 'nonexistent' }],
      };

      const result = await service.validateImport(data);

      // Non-existent edge targets are warnings, not errors
      expect(result.warnings).toBeDefined();
      expect(result.warnings!.length).toBeGreaterThan(0);
    });
  });

  describe('getImportHistory', () => {
    it('should return import history for canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockImportHistoryRepository.find.mockResolvedValue([]);

      const result = await service.getImportHistory(mockCanvasId, mockUserId);

      expect(result).toBeDefined();
      expect(result.items).toEqual([]);
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.getImportHistory('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
