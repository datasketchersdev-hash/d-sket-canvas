import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { OgImageController } from '../og-image.controller';
import { OgImageService } from '../og-image.service';

describe('OgImageController', () => {
  let controller: OgImageController;
  const mockOgImageService = { getThumbnailUrl: jest.fn(), findShareLinkWithCanvas: jest.fn() };
  const mockConfigService = {
    get: jest.fn((key: string, fallback): string => {
      if (key === 'frontendUrl') return 'https://canvas.test.io';
      return fallback;
    }),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    // Re-mock configService.get for constructor
    mockConfigService.get.mockImplementation((key: string, fallback): string => {
      if (key === 'frontendUrl') return 'https://canvas.test.io';
      return fallback;
    });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OgImageController],
      providers: [
        { provide: OgImageService, useValue: mockOgImageService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();
    controller = module.get<OgImageController>(OgImageController);
  });

  describe('serveOgPage', () => {
    it('should return HTML with OG meta tags', async () => {
      mockOgImageService.findShareLinkWithCanvas.mockResolvedValue({
        id: 'link-1',
        token: 'abc123',
        isActive: true,
        canvasId: 'canvas-1',
        canvas: {
          id: 'canvas-1',
          name: 'Test Canvas',
          description: 'A description',
          thumbnailUrl: 'og.png',
        },
      });

      const mockRes = {
        setHeader: jest.fn(),
        send: jest.fn(),
      } as any;

      await controller.serveOgPage('abc123', mockRes);

      const html = mockRes.send.mock.calls[0][0];
      expect(html).toContain('og:title');
      expect(html).toContain('Test Canvas');
      expect(html).toContain('og:image');
      expect(html).toContain('og:description');
      expect(html).toContain('noindex, nofollow');
      expect(html).toContain('A description');
      expect(html).toContain('https://canvas.test.io/share/abc123');
      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html; charset=utf-8');
    });

    it('should throw 404 for missing share link', async () => {
      mockOgImageService.findShareLinkWithCanvas.mockResolvedValue(null);
      const mockRes = { setHeader: jest.fn(), send: jest.fn() } as any;
      await expect(controller.serveOgPage('bad-token', mockRes)).rejects.toThrow(NotFoundException);
    });
  });

  describe('serveOgImage', () => {
    it('should redirect to thumbnail URL', async () => {
      mockOgImageService.getThumbnailUrl.mockResolvedValue('https://cdn.test.io/thumb.png');
      const mockRes = { redirect: jest.fn() } as any;

      await controller.serveOgImage('canvas-1', mockRes);

      expect(mockOgImageService.getThumbnailUrl).toHaveBeenCalledWith('canvas-1');
      expect(mockRes.redirect).toHaveBeenCalledWith(302, 'https://cdn.test.io/thumb.png');
    });
  });
});
