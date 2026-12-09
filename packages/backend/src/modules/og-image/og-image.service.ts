import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');
import { CanvasStatus } from '../../entities/canvas.entity';
import { ShareLink } from '../../entities/share-link.entity';
import { StorageService } from '../../common/storage/storage.service';
import { renderCanvasToSvg } from './svg-renderer';
import {
  OG_IMAGE_CANVAS_REPOSITORY,
  OG_IMAGE_SHARE_LINK_REPOSITORY,
  IOgImageCanvasRepository,
  IOgImageShareLinkRepository,
} from './repositories';

/** OG image canvas dimensions (standard open-graph spec) */
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
/** Height of the D-Sket branding bar at the bottom of the branded OG image */
const BRAND_BAR_HEIGHT = 56;

/** Debounce window per canvas — suppress redundant regenerations */
const DEBOUNCE_MS = 10_000;

@Injectable()
export class OgImageService {
  private readonly logger = new Logger(OgImageService.name);
  private readonly pendingTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    @Inject(OG_IMAGE_CANVAS_REPOSITORY)
    private readonly canvasRepository: IOgImageCanvasRepository,
    @Inject(OG_IMAGE_SHARE_LINK_REPOSITORY)
    private readonly shareLinkRepository: IOgImageShareLinkRepository,
    private readonly storageService: StorageService,
  ) {}

  /**
   * Only show public preview metadata for a currently usable passwordless link.
   */
  async findShareLinkWithCanvas(token: string): Promise<{
    token: string;
    canvasId: string;
    canvas: { id: string; name: string; description: string; thumbnailUrl: string };
  } | null> {
    const link = await this.shareLinkRepository.findOne({
      where: { token, isActive: true },
      relations: ['canvas'],
      select: {
        id: true,
        token: true,
        isActive: true,
        passwordHash: true,
        expiresAt: true,
        maxUses: true,
        useCount: true,
        canvasId: true,
        canvas: { id: true, name: true, description: true, thumbnailUrl: true, status: true },
      },
    });
    if (!link?.isActive || !link.canvas || link.canvas.status === CanvasStatus.DELETED || link.passwordHash) return null;
    if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) return null;
    if (link.maxUses !== null && link.useCount >= link.maxUses) return null;
    return link as typeof link & {
      canvas: { id: string; name: string; description: string; thumbnailUrl: string };
    };
  }

  /**
   * Generate a PNG thumbnail from canvas nodes/edges, upload to storage,
   * and persist the URL in Canvas.thumbnailUrl.
   *
   * @returns The public/signed URL of the generated thumbnail
   */
  async generateThumbnail(canvasId: string): Promise<string> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, nodes: true, edges: true, thumbnailUrl: true, status: true },
    });

    if (!canvas || canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const svg = renderCanvasToSvg(canvas.nodes ?? [], canvas.edges ?? []);

    // #356: sharp pipeline can fail on invalid/empty SVG — generate a minimal fallback PNG
    let pngBuffer: Buffer;
    try {
      pngBuffer = await sharp(Buffer.from(svg)).png({ quality: 80 }).toBuffer();
    } catch (sharpErr) {
      this.logger.warn(
        `Sharp failed to render SVG for canvas ${canvasId}, using fallback: ${sharpErr instanceof Error ? sharpErr.message : String(sharpErr)}`,
      );
      const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#f1f5f9"/></svg>`;
      pngBuffer = await sharp(Buffer.from(fallbackSvg)).png({ quality: 80 }).toBuffer();
    }

    const storageKey = `og-thumbnails/${canvasId}.png`;
    const metadata = await this.storageService.uploadBuffer(pngBuffer, {
      key: storageKey,
      contentType: 'image/png',
      isPublic: true,
    });

    // Persist the storage key (not a signed URL) so we can always regenerate URLs
    await this.canvasRepository.update(canvasId, { thumbnailUrl: storageKey });

    this.logger.log(`OG thumbnail generated for canvas ${canvasId} (${pngBuffer.length} bytes)`);
    return metadata.url ?? storageKey;
  }

  /**
   * Get the thumbnail URL for a canvas.
   * If no thumbnail exists yet, generates one on-demand.
   */
  async getThumbnailUrl(canvasId: string): Promise<string> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, thumbnailUrl: true, isPublic: true, status: true },
    });

    if (!canvas?.isPublic || canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    if (canvas.thumbnailUrl) {
      return this.storageService.getSignedUrl(canvas.thumbnailUrl, 86400); // 24h
    }

    return this.generateThumbnail(canvasId);
  }

  /**
   * Generate a branded OG image (PNG) for social sharing.
   *
   * The image is:
   *   - Canvas rendered at 1200x630
   *   - D-Sket branding bar (56px) composited at the bottom
   *     containing logo + canvas name + d-sket.dev domain
   *
   * Returns the PNG as a Buffer so the controller can stream it directly.
   */
  async generateBrandedOgImage(canvasId: string): Promise<Buffer> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, name: true, nodes: true, edges: true, isPublic: true, status: true },
    });

    if (!canvas?.isPublic || canvas.status === CanvasStatus.DELETED) {
      // Return NotFoundException regardless of whether the canvas exists or is private
      // to avoid leaking existence of private canvases to unauthenticated callers.
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const svg = renderCanvasToSvg(canvas.nodes ?? [], canvas.edges ?? []);

    // #356: Render canvas SVG — fall back to blank if sharp fails
    let canvasPng: Buffer;
    try {
      canvasPng = await sharp(Buffer.from(svg))
        .resize(OG_WIDTH, OG_HEIGHT, { fit: 'fill' })
        .png()
        .toBuffer();
    } catch (sharpErr) {
      this.logger.warn(
        `Sharp failed to render SVG for branded OG image (canvas ${canvasId}): ${sharpErr instanceof Error ? sharpErr.message : String(sharpErr)}`,
      );
      const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}"><rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#f1f5f9"/></svg>`;
      canvasPng = await sharp(Buffer.from(fallbackSvg))
        .resize(OG_WIDTH, OG_HEIGHT)
        .png()
        .toBuffer();
    }

    // Branding overlay — transparent except bottom bar
    const title = escapeXmlAttr((canvas.name ?? 'Untitled Canvas').slice(0, 60));
    const brandOverlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}">
  <rect x="0" y="${OG_HEIGHT - BRAND_BAR_HEIGHT}" width="${OG_WIDTH}" height="${BRAND_BAR_HEIGHT}" fill="#0f172a" fill-opacity="0.93"/>
  <text x="24" y="${OG_HEIGHT - 16}" font-family="Arial,Helvetica,sans-serif" font-size="20" font-weight="700" fill="#f8fafc">D-SKET</text>
  <text x="90" y="${OG_HEIGHT - 16}" font-family="Arial,Helvetica,sans-serif" font-size="15" fill="#94a3b8">Canvas</text>
  <text x="${OG_WIDTH / 2}" y="${OG_HEIGHT - 16}" font-family="Arial,Helvetica,sans-serif" font-size="15" fill="#e2e8f0" text-anchor="middle">${title}</text>
  <text x="${OG_WIDTH - 24}" y="${OG_HEIGHT - 16}" font-family="Arial,Helvetica,sans-serif" font-size="13" fill="#64748b" text-anchor="end">d-sket.dev</text>
</svg>`;

    // #356: composite can fail — return plain canvas PNG without branding bar as fallback
    let branded: Buffer;
    try {
      branded = await sharp(canvasPng)
        .composite([{ input: Buffer.from(brandOverlay), top: 0, left: 0 }])
        .png({ quality: 90 })
        .toBuffer();
    } catch (compositeErr) {
      this.logger.warn(
        `Brand overlay composite failed for canvas ${canvasId}, returning unbranded PNG: ${compositeErr instanceof Error ? compositeErr.message : String(compositeErr)}`,
      );
      branded = canvasPng;
    }

    this.logger.debug(
      `Branded OG image generated for canvas ${canvasId} (${branded.length} bytes)`,
    );
    return branded;
  }

  /**
   * Schedule a debounced thumbnail regeneration.
   * Multiple rapid calls for the same canvas collapse into one.
   */
  scheduleRegeneration(canvasId: string): void {
    const existing = this.pendingTimers.get(canvasId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(async () => {
      this.pendingTimers.delete(canvasId);
      try {
        await this.generateThumbnail(canvasId);
      } catch (err) {
        this.logger.error(`Failed to regenerate thumbnail for ${canvasId}: ${err}`);
      }
    }, DEBOUNCE_MS);

    this.pendingTimers.set(canvasId, timer);
  }
}

/** Escape characters that are unsafe inside SVG attribute values */
function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
