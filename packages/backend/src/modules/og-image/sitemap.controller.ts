import { Controller, Get, Header, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { Public } from '../auth/decorators';
import { SkipThrottle } from '@nestjs/throttler';

const PUBLIC_PAGES = ['/', '/terms', '/privacy'];

@ApiTags('SEO')
@Controller()
export class SitemapController {
  constructor(private readonly configService: ConfigService) {}

  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @Public()
  @Get('sitemap.xml')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'XML sitemap for public site pages' })
  @ApiResponse({ status: 200, description: 'XML sitemap', content: { 'application/xml': {} } })
  async getSitemap(@Res() res: Response): Promise<void> {
    const frontendUrl = this.configService.get<string>('frontendUrl', '').replace(/\/+$/, '');
    const urlEntries = (frontendUrl ? PUBLIC_PAGES : [])
      .map(path => `  <url><loc>${escXml(frontendUrl + path)}</loc></url>`)
      .join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urlEntries,
      '</urlset>',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  }
}

/** Escape special XML characters to prevent XML injection */
function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
