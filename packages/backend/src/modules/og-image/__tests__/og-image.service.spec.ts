import { Test, TestingModule } from '@nestjs/testing';
import { OgImageService } from '../og-image.service';
import { CanvasStatus } from '../../../entities/canvas.entity';
import { StorageService } from '../../../common/storage/storage.service';
import { OG_IMAGE_CANVAS_REPOSITORY, OG_IMAGE_SHARE_LINK_REPOSITORY } from '../repositories';

// Mock sharp (CommonJS require)
const mockSharpInstance = {
  png: jest.fn().mockReturnThis(),
  toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-png')),
};
jest.mock('sharp', () => jest.fn(() => mockSharpInstance));

describe('OgImageService', () => {
  let service: OgImageService;
  const mockCanvasRepo = {
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const mockStorageService = {
    uploadBuffer: jest.fn(),
    getSignedUrl: jest.fn(),
  };
  const mockShareLinkRepo = { findOne: jest.fn() };

  const baseCanvas = {
    id: 'canvas-1',
    nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Test' }],
    edges: [],
    thumbnailUrl: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OgImageService,
        { provide: OG_IMAGE_CANVAS_REPOSITORY, useValue: mockCanvasRepo },
        { provide: OG_IMAGE_SHARE_LINK_REPOSITORY, useValue: mockShareLinkRepo },
        { provide: StorageService, useValue: mockStorageService },
      ],
    }).compile();
    service = module.get<OgImageService>(OgImageService);
  });

  describe('findShareLinkWithCanvas', () => {
    const activeLink = {
      isActive: true, passwordHash: null, expiresAt: null, maxUses: null, useCount: 0,
      canvas: { ...baseCanvas, status: CanvasStatus.ACTIVE },
    };

    it.each([
      { isActive: false },
      { passwordHash: 'synthetic-digest' },
      { expiresAt: new Date(0) },
      { maxUses: 1, useCount: 1 },
      { canvas: { ...baseCanvas, status: CanvasStatus.DELETED } },
    ])('does not return protected or unusable canvas metadata', async (changes) => {
      mockShareLinkRepo.findOne.mockResolvedValue({ ...activeLink, ...changes });
      await expect(service.findShareLinkWithCanvas('fixture-token')).resolves.toBeNull();
    });

    it('allows metadata for a usable passwordless share', async () => {
      mockShareLinkRepo.findOne.mockResolvedValue(activeLink);
      await expect(service.findShareLinkWithCanvas('fixture-token')).resolves.toMatchObject({ canvas: baseCanvas });
    });
  });

  describe('generateThumbnail', () => {
    it('should render SVG → PNG, upload, and update canvas', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...baseCanvas });
      mockStorageService.uploadBuffer.mockResolvedValue({
        key: 'og-thumbnails/canvas-1.png',
        url: 'https://cdn.example.com/og-thumbnails/canvas-1.png',
      });

      const url = await service.generateThumbnail('canvas-1');

      expect(mockStorageService.uploadBuffer).toHaveBeenCalledWith(
        expect.any(Buffer),
        expect.objectContaining({
          key: 'og-thumbnails/canvas-1.png',
          contentType: 'image/png',
          isPublic: true,
        }),
      );
      expect(mockCanvasRepo.update).toHaveBeenCalledWith('canvas-1', {
        thumbnailUrl: 'og-thumbnails/canvas-1.png',
      });
      expect(url).toBe('https://cdn.example.com/og-thumbnails/canvas-1.png');
    });

    it('should throw if canvas not found', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);
      await expect(service.generateThumbnail('missing')).rejects.toThrow(
        'Canvas missing not found',
      );
    });
  });

  describe('getThumbnailUrl', () => {
    it('should return signed URL if thumbnail exists', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({
        id: 'canvas-1',
        thumbnailUrl: 'og-thumbnails/canvas-1.png',
        isPublic: true,
      });
      mockStorageService.getSignedUrl.mockResolvedValue('https://signed-url.com/canvas-1.png');

      const url = await service.getThumbnailUrl('canvas-1');

      expect(mockStorageService.getSignedUrl).toHaveBeenCalledWith(
        'og-thumbnails/canvas-1.png',
        86400,
      );
      expect(url).toBe('https://signed-url.com/canvas-1.png');
    });

    it('should generate thumbnail on-demand if none exists', async () => {
      // First call (getThumbnailUrl) — no thumbnail
      mockCanvasRepo.findOne
        .mockResolvedValueOnce({ id: 'canvas-1', thumbnailUrl: null, isPublic: true })
        // Second call (generateThumbnail)
        .mockResolvedValueOnce({ ...baseCanvas, isPublic: true });
      mockStorageService.uploadBuffer.mockResolvedValue({
        key: 'og-thumbnails/canvas-1.png',
        url: 'https://cdn.example.com/og-thumbnails/canvas-1.png',
      });

      const url = await service.getThumbnailUrl('canvas-1');

      expect(mockStorageService.uploadBuffer).toHaveBeenCalled();
      expect(url).toBe('https://cdn.example.com/og-thumbnails/canvas-1.png');
    });
  });

  describe('scheduleRegeneration', () => {
    it('should debounce rapid calls', () => {
      jest.useFakeTimers();

      service.scheduleRegeneration('canvas-1');
      service.scheduleRegeneration('canvas-1');
      service.scheduleRegeneration('canvas-1');

      // Only the timer should be set, no immediate calls
      expect(mockCanvasRepo.findOne).not.toHaveBeenCalled();

      jest.useRealTimers();
    });
  });
});
