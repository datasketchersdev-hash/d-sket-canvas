import { Controller, Get, Param, Res, Header, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { Public } from '../auth/decorators';
import { SkipThrottle } from '@nestjs/throttler';
import { OgImageService } from './og-image.service';

@ApiTags('OG Image')
@Controller()
export class OgImageController {
  private readonly frontendUrl: string;

  constructor(
    private readonly ogImageService: OgImageService,
    private readonly configService: ConfigService,
  ) {
    this.frontendUrl = this.configService.get<string>('frontendUrl', 'http://localhost:5173');
  }

  /**
   * Serve OG meta tags for social-media crawlers.
   * Browsers get redirected to the frontend SPA.
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @Public()
  @Get('shared/:token')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Referrer-Policy', 'no-referrer')
  @ApiOperation({ summary: 'OG meta page for shared canvas link' })
  @ApiParam({ name: 'token', description: 'Share link token' })
  @ApiResponse({ status: 200, description: 'HTML with OG meta tags' })
  @ApiResponse({ status: 404, description: 'Share link not found' })
  async serveOgPage(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const link = await this.ogImageService.findShareLinkWithCanvas(token);

    if (!link) {
      throw new NotFoundException('Share link not found');
    }

    const canvas = link.canvas;
    const title = canvas.name || 'D-SKET Canvas';
    const description = canvas.description || 'Real-time collaborative canvas';
    const ogImageUrl = `${this.frontendUrl}/api/v1/og/${canvas.id}`;
    const canonicalUrl = `${this.frontendUrl}/share/${token}`;

    const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="robots" content="noindex, nofollow">
  <title>${escHtml(title)}</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escHtml(title)}">
  <meta property="og:description" content="${escHtml(description)}">
  <meta property="og:image" content="${escHtml(ogImageUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:url" content="${escHtml(canonicalUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escHtml(title)}">
  <meta name="twitter:description" content="${escHtml(description)}">
  <meta name="twitter:image" content="${escHtml(ogImageUrl)}">
  <meta http-equiv="refresh" content="0;url=${escHtml(canonicalUrl)}">
</head>
<body>
  <p>Redirecting to <a href="${escHtml(canonicalUrl)}">${escHtml(title)}</a>...</p>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  /**
   * Serve the actual OG image (PNG) for a canvas.
   * Legacy redirect endpoint — kept for backwards compatibility.
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @Public()
  @Get('og-image/:canvasId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get OG image for a canvas (redirect)' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({ status: 302, description: 'Redirect to PNG image URL' })
  async serveOgImage(@Param('canvasId') canvasId: string, @Res() res: Response): Promise<void> {
    const url = await this.ogImageService.getThumbnailUrl(canvasId);
    res.redirect(302, url);
  }

  /**
   * Stream the branded OG image (PNG) directly — no redirect.
   *
   * Returns a 1200×630 PNG with canvas content and a D-Sket branding bar.
   * Used by social-media crawlers referenced in the <meta property="og:image"> tag.
   */
  @SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
  @Public()
  @Get('og/:canvasId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get branded OG image for a canvas (direct PNG stream)' })
  @ApiParam({ name: 'canvasId', description: 'Canvas ID' })
  @ApiResponse({ status: 200, description: '1200×630 PNG with D-Sket branding' })
  @ApiResponse({ status: 404, description: 'Canvas not found' })
  async serveBrandedOgImage(
    @Param('canvasId') canvasId: string,
    @Res() res: Response,
  ): Promise<void> {
    const png = await this.ogImageService.generateBrandedOgImage(canvasId);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', png.length);
    res.end(png);
  }
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
