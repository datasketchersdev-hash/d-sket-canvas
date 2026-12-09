import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { SitemapController } from '../sitemap.controller';

describe('SitemapController', () => {
  it.each([
    ['https://canvas.example.invalid/', 'https://canvas.example.invalid'],
    ['https://selfhost.example.invalid', 'https://selfhost.example.invalid'],
  ])('uses the frontend origin configured as %s', async (frontendUrl, expectedOrigin) => {
    const module = await Test.createTestingModule({
      controllers: [SitemapController],
      providers: [
        { provide: ConfigService, useValue: new ConfigService({ frontendUrl }) },
      ],
    }).compile();
    const controller = module.get(SitemapController);
    const response = { setHeader: jest.fn(), send: jest.fn() };

    await controller.getSitemap(response as unknown as Response);

    expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'application/xml; charset=utf-8');
    expect(response.send).toHaveBeenCalledWith(
      expect.stringContaining(`<loc>${expectedOrigin}/terms</loc>`),
    );
    expect(response.send.mock.calls[0][0]).not.toContain('/share/');
  });
});
