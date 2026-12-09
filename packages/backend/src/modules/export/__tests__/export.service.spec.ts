import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, Repository } from 'typeorm';
import { EXPORT_CANVAS_REPOSITORY, EXPORT_SETTINGS_REPOSITORY } from '../repositories';
import { NotFoundException } from '@nestjs/common';

import { ExportService } from '../export.service';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { ExportSettings, ExportFormat } from '../../../entities/export-settings.entity';
import { StorageService } from '../../../common/storage';
import { PlanLimitService } from '../../subscription/plan-limit.service';
import { PermissionService } from '../../permission/permission.service';

describe('ExportService', () => {
  let service: ExportService;
  let canvasRepository: jest.Mocked<Repository<Canvas>>;
  let exportSettingsRepository: jest.Mocked<Repository<ExportSettings>>;
  let storageService: any;
  let planLimitService: jest.Mocked<PlanLimitService>;

  const mockUserId = 'user-123';
  const mockCanvasId = 'canvas-123';

  const mockCanvas: Partial<Canvas> = {
    id: mockCanvasId,
    name: 'Test Canvas',
    ownerId: mockUserId,
    nodes: [{ id: 'node-1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hello' }],
    edges: [],
    status: CanvasStatus.ACTIVE,
    isPublic: false,
    version: 1,
    description: 'Test description',
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    owner: { id: mockUserId, name: 'Test User' } as any,
  };

  const mockStorageService = {
    upload: jest.fn().mockResolvedValue('https://storage.example.com/exports/test.json'),
    uploadBuffer: jest.fn().mockResolvedValue({
      url: 'https://storage.example.com/exports/test.json',
      key: 'exports/test.json',
      size: 1024,
    }),
    getSignedUrl: jest
      .fn()
      .mockResolvedValue('https://storage.example.com/exports/test.json?signed=1'),
    getPresignedUrl: jest
      .fn()
      .mockResolvedValue('https://storage.example.com/exports/test.json?signed=1'),
    getDownloadUrl: jest
      .fn()
      .mockResolvedValue('https://storage.example.com/exports/test.json?download=1'),
    delete: jest.fn().mockResolvedValue(undefined),
  };

  const mockCanvasRepository = {
    findOne: jest.fn(),
    findAll: jest.fn(),
  };

  const mockExportSettingsRepository = {
    findOne: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  // Default: Pro plan (customBranding = true, no watermark)
  const mockPlanLimitService = {
    getFeatures: jest.fn().mockResolvedValue({ customBranding: true }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExportService,
        { provide: EXPORT_CANVAS_REPOSITORY, useValue: mockCanvasRepository },
        { provide: EXPORT_SETTINGS_REPOSITORY, useValue: mockExportSettingsRepository },
        { provide: StorageService, useValue: mockStorageService },
        { provide: PlanLimitService, useValue: mockPlanLimitService },
        { provide: PermissionService, useValue: {
          checkCanvasPermission: jest.fn(async (userId, canvasId) => {
            const canvas = await mockCanvasRepository.findOne({ where: { id: canvasId } });
            return !!canvas && (canvas.ownerId === userId || canvas.isPublic);
          }),
        } },
        { provide: DataSource, useValue: {
          transaction: jest.fn(async callback => callback({ getRepository: () => mockExportSettingsRepository })),
        } },
      ],
    }).compile();

    service = module.get<ExportService>(ExportService);
    canvasRepository = module.get(EXPORT_CANVAS_REPOSITORY);
    exportSettingsRepository = module.get(EXPORT_SETTINGS_REPOSITORY);
    storageService = module.get(StorageService);
    planLimitService = module.get(PlanLimitService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('exportToJSON', () => {
    it('should export canvas to JSON format', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToJSON(mockCanvasId, mockUserId);

      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('filename');
      expect(result).toHaveProperty('format', ExportFormat.JSON);
      expect(result).toHaveProperty('mimeType', 'application/json');
      expect(result).toHaveProperty('size');
      expect(mockStorageService.uploadBuffer).toHaveBeenCalled();
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.exportToJSON('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user has no access', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: false,
      });

      await expect(service.exportToJSON(mockCanvasId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should export with custom options', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToJSON(mockCanvasId, mockUserId, {
        prettyPrint: true,
        includeMetadata: true,
      });

      expect(result).toHaveProperty('url');
      expect(result.format).toBe(ExportFormat.JSON);
    });
  });

  describe('exportToPNG', () => {
    it('should export canvas to PNG format', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToPNG(mockCanvasId, mockUserId);

      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('format', ExportFormat.PNG);
      expect(result).toHaveProperty('mimeType', 'image/png');
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.exportToPNG('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('exportToSVG', () => {
    it('retains full text, decision shape, and branch labels in the downloadable SVG', async () => {
      const label = 'Alex reviews every written instruction before deciding whether clarification is needed';
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        nodes: [
          { id: 'review', type: 'text', x: 0, y: 0, width: 260, height: 100, text: label },
          { id: 'decision', type: 'flowchart-decision', x: 0, y: 180, width: 260, height: 100, text: 'All steps clear?' },
        ],
        edges: [{ id: 'branch', fromNode: 'review', toNode: 'decision', toEnd: 'arrow', label: 'Yes' }],
      });
      await service.exportToSVG(mockCanvasId, mockUserId, { includeBackground: false, addViewBox: false });
      const svg = mockStorageService.uploadBuffer.mock.calls.at(-1)![0].toString('utf8');
      expect(svg).toContain('<title>' + label + '</title>');
      expect(svg).toContain('All steps clear?');
      expect(svg).toContain('>Yes</text>');
      expect(svg).toMatch(/<polygon points="[^"]+ [^"]+ [^"]+ [^"]+"/);
      expect(svg).toContain('fill="transparent"');
      expect(svg).not.toContain('viewBox=');
      expect(svg).not.toContain('…');
    });

    it('should export canvas to SVG format', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToSVG(mockCanvasId, mockUserId);

      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('format', ExportFormat.SVG);
      expect(result).toHaveProperty('mimeType');
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.exportToSVG('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('exportToPDF', () => {
    it('should export canvas to PDF format', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToPDF(mockCanvasId, mockUserId);

      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('format', ExportFormat.PDF);
      expect(result).toHaveProperty('mimeType', 'application/pdf');
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.exportToPDF('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getExportSettings', () => {
    it('should return export settings for canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockExportSettingsRepository.findAll.mockResolvedValue([]);

      const result = await service.getExportSettings(mockCanvasId, mockUserId);

      expect(result).toBeDefined();
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.getExportSettings('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('saveExportSettings', () => {
    it('should save export settings', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockExportSettingsRepository.findOne.mockResolvedValue(null);
      mockExportSettingsRepository.create.mockReturnValue({
        id: 'settings-1',
        canvasId: mockCanvasId,
        format: ExportFormat.PNG,
      });
      mockExportSettingsRepository.save.mockResolvedValue({
        id: 'settings-1',
        canvasId: mockCanvasId,
        format: ExportFormat.PNG,
      });

      const result = await service.saveExportSettings(mockCanvasId, mockUserId, {
        format: ExportFormat.PNG,
        pngSettings: { scale: 2, background: '#ffffff' },
      });

      expect(result).toBeDefined();
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.saveExportSettings('nonexistent', mockUserId, {
          format: ExportFormat.PNG,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getExportPreview', () => {
    it('should return export preview', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.getExportPreview(mockCanvasId, mockUserId);

      expect(result).toHaveProperty('thumbnailUrl');
      expect(result).toHaveProperty('width');
      expect(result).toHaveProperty('height');
    });

    it('should throw BusinessException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.getExportPreview('nonexistent', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Access Control', () => {
    it('should allow owner to export', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.exportToJSON(mockCanvasId, mockUserId);

      expect(result).toBeDefined();
    });

    it('should allow access to public canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: true,
      });

      const result = await service.exportToJSON(mockCanvasId, mockUserId);

      expect(result).toBeDefined();
    });

    it('should deny access to private canvas by non-owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: false,
      });

      await expect(service.exportToJSON(mockCanvasId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Watermark (Free/Pro plan branding)', () => {
    it('Free plan — exportToPNG should call PlanLimitService and resolve (watermark applied)', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockPlanLimitService.getFeatures.mockResolvedValueOnce({ customBranding: false });

      const result = await service.exportToPNG(mockCanvasId, mockUserId);

      expect(planLimitService.getFeatures).toHaveBeenCalledWith(mockUserId);
      expect(result).toHaveProperty('url');
    });

    it('Pro plan — exportToPNG should not apply watermark (customBranding: true)', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockPlanLimitService.getFeatures.mockResolvedValueOnce({ customBranding: true });

      const result = await service.exportToPNG(mockCanvasId, mockUserId);

      expect(planLimitService.getFeatures).toHaveBeenCalledWith(mockUserId);
      expect(result).toHaveProperty('url');
    });

    it('Free plan — exportToSVG should call PlanLimitService', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockPlanLimitService.getFeatures.mockResolvedValueOnce({ customBranding: false });

      const result = await service.exportToSVG(mockCanvasId, mockUserId);

      expect(planLimitService.getFeatures).toHaveBeenCalledWith(mockUserId);
      expect(result).toHaveProperty('url');
    });

    it('Free plan — PDF branding is applied once at page level', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockPlanLimitService.getFeatures.mockResolvedValueOnce({ customBranding: false });

      const render = jest.spyOn(service as any, 'renderCanvasToPng');
      const result = await service.exportToPDF(mockCanvasId, mockUserId);
      expect(render).toHaveBeenCalledWith(mockCanvas, expect.objectContaining({ needsWatermark: false }));
      render.mockRestore();

      expect(planLimitService.getFeatures).toHaveBeenCalledWith(mockUserId);
      expect(result).toHaveProperty('url');
    });
  });
});
