import { Injectable, Logger, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PDFDocument = require('pdfkit');
import { Canvas, CanvasNode, CanvasEdge } from '../../entities/canvas.entity';
import { renderCanvasToSvg } from '../og-image/svg-renderer';
import {
  ExportSettings,
  ExportFormat,
  ExportSettingsData,
  PngExportSettings,
  PdfExportSettings,
  SvgExportSettings,
  JsonExportSettings,
} from '../../entities/export-settings.entity';
import { PermissionService } from '../permission/permission.service';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { StorageService } from '../../common/storage';
import { PlanLimitService } from '../subscription/plan-limit.service';
import {
  EXPORT_CANVAS_REPOSITORY,
  EXPORT_SETTINGS_REPOSITORY,
  IExportCanvasRepository,
  IExportSettingsRepository,
} from './repositories';
import {
  ExportResultDto,
  ExportPreviewDto,
  SaveExportSettingsDto,
  ExportSettingsResponseDto,
  AllExportSettingsResponseDto,
} from './dto';

/**
 * JSON Canvas format for export
 */
interface JsonCanvasFormat {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  metadata?: {
    name?: string;
    description?: string | undefined;
    version?: number;
    createdAt?: string;
    updatedAt?: string;
    viewport?: { x: number; y: number; zoom: number };
    settings?: Record<string, unknown>;
  };
}

/**
 * Export Service
 *
 * Handles canvas export operations including:
 * - JSON Canvas format export
 * - PNG image export
 * - SVG export
 * - PDF document export
 * - Export settings management
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  /**
   * Maximum dimension limits for PNG export to prevent memory bombs
   * Max dimension: 4096px, Max total pixels: 16MP (16,777,216 pixels)
   */
  private readonly MAX_PNG_DIMENSION = 4096;
  private readonly MAX_PNG_PIXELS = 16 * 1024 * 1024; // 16 megapixels

  /** Watermark text shown on Free-plan exports */
  private static readonly WATERMARK_TEXT = 'Made with D-Sket Canvas';

  constructor(
    @Inject(EXPORT_CANVAS_REPOSITORY)
    private readonly canvasRepository: IExportCanvasRepository,
    @Inject(EXPORT_SETTINGS_REPOSITORY)
    private readonly exportSettingsRepository: IExportSettingsRepository,
    private readonly storageService: StorageService,
    private readonly planLimitService: PlanLimitService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly permissionService: PermissionService,
  ) {}

  /**
   * Export canvas to JSON Canvas format
   * @param canvasId - Canvas ID to export
   * @param userId - User ID for permission check
   * @param options - JSON export options
   * @returns Export result with download URL
   */
  async exportToJSON(
    canvasId: string,
    userId: string,
    options: JsonExportSettings = {},
  ): Promise<ExportResultDto> {
    this.logger.debug(`Exporting canvas ${canvasId} to JSON`);

    const canvas = await this.getCanvasForExport(canvasId, userId);
    const {
      includeMetadata = true,
      prettyPrint = true,
      includeViewport = true,
      includeHistory: _includeHistory = false, // PHASE3: version history export
      formatVersion: _formatVersion = '1.0', // PHASE3: format versioning
    } = options;

    // Build JSON Canvas data
    const jsonData: JsonCanvasFormat = {
      nodes: canvas.nodes,
      edges: canvas.edges,
    };

    // Add metadata if requested
    if (includeMetadata || includeViewport) {
      jsonData.metadata = {};

      if (includeMetadata) {
        jsonData.metadata.name = canvas.name;
        jsonData.metadata.description = canvas.description || undefined;
        jsonData.metadata.version = canvas.version;
        jsonData.metadata.createdAt = canvas.createdAt.toISOString();
        jsonData.metadata.updatedAt = canvas.updatedAt.toISOString();
      }

      if (includeViewport) {
        jsonData.metadata.viewport = canvas.viewport;
        jsonData.metadata.settings = canvas.settings as Record<string, unknown>;
      }
    }

    // Serialize JSON
    const jsonString = prettyPrint ? JSON.stringify(jsonData, null, 2) : JSON.stringify(jsonData);

    const buffer = Buffer.from(jsonString, 'utf-8');
    const filename = this.sanitizeFilename(canvas.name) + '.canvas';

    // Upload to storage
    let metadata: Awaited<ReturnType<typeof this.storageService.uploadBuffer>>;
    let url: string;
    try {
      metadata = await this.storageService.uploadBuffer(buffer, {
        directory: 'exports',
        filename: `${canvasId}-${Date.now()}.canvas`,
        contentType: 'application/json',
        expiresIn: 86400, // 24 hours
      });
      url = await this.storageService.getDownloadUrl(metadata.key, {
        expiresIn: 3600,
        downloadFilename: filename,
      });
    } catch (error) {
      this.logger.error(
        `JSON export storage failed for canvas ${canvasId}: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadRequestException('파일 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    }

    return {
      url,
      filename,
      size: metadata.size,
      format: ExportFormat.JSON,
      mimeType: 'application/json',
      expiresAt: metadata.expiresAt!,
      canvasId,
      canvasName: canvas.name,
    };
  }

  /**
   * Export canvas to PNG image
   * @param canvasId - Canvas ID to export
   * @param userId - User ID for permission check
   * @param options - PNG export options
   * @returns Export result with download URL
   */
  async exportToPNG(
    canvasId: string,
    userId: string,
    options: PngExportSettings = {},
  ): Promise<ExportResultDto> {
    this.logger.debug(`Exporting canvas ${canvasId} to PNG`);

    const canvas = await this.getCanvasForExport(canvasId, userId);
    const {
      width = 1920,
      height = 1080,
      scale = 1,
      background = '#ffffff',
      transparent = false,
      pixelRatio = 2,
    } = options;

    // Calculate final dimensions with scale applied
    const finalWidth = Math.round(width * scale);
    const finalHeight = Math.round(height * scale);

    // Validate dimensions to prevent memory bomb attacks
    this.validatePngDimensions(finalWidth, finalHeight, pixelRatio);

    // Determine plan to decide whether to apply watermark
    const features = await this.planLimitService.getFeatures(userId);
    const needsWatermark = !features.customBranding;

    // Render canvas SVG → PNG using Sharp
    const pngBuffer = await this.renderCanvasToPng(canvas, {
      width: finalWidth,
      height: finalHeight,
      background: transparent ? 'transparent' : background,
      pixelRatio,
      needsWatermark,
    });

    const filename = this.sanitizeFilename(canvas.name) + '.png';

    // Upload to storage
    let metadata: Awaited<ReturnType<typeof this.storageService.uploadBuffer>>;
    let url: string;
    try {
      metadata = await this.storageService.uploadBuffer(pngBuffer, {
        directory: 'exports',
        filename: `${canvasId}-${Date.now()}.png`,
        contentType: 'image/png',
        expiresIn: 86400,
      });
      url = await this.storageService.getDownloadUrl(metadata.key, {
        expiresIn: 3600,
        downloadFilename: filename,
      });
    } catch (error) {
      this.logger.error(
        `PNG export storage failed for canvas ${canvasId}: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadRequestException('파일 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    }

    return {
      url,
      filename,
      size: metadata.size,
      format: ExportFormat.PNG,
      mimeType: 'image/png',
      expiresAt: metadata.expiresAt!,
      canvasId,
      canvasName: canvas.name,
    };
  }

  /**
   * Export canvas to SVG
   * @param canvasId - Canvas ID to export
   * @param userId - User ID for permission check
   * @param options - SVG export options
   * @returns Export result with download URL
   */
  async exportToSVG(
    canvasId: string,
    userId: string,
    options: SvgExportSettings = {},
  ): Promise<ExportResultDto> {
    this.logger.debug(`Exporting canvas ${canvasId} to SVG`);

    const canvas = await this.getCanvasForExport(canvasId, userId);
    const {
      includeStyles = true,
      minify = false,
      embedFonts: _embedFonts = false, // PHASE3: font embedding for offline use
      includeBackground = true,
      addViewBox = true,
    } = options;

    // Calculate bounds from nodes
    const bounds = this.calculateCanvasBounds(canvas.nodes);
    const padding = 20;
    const width = bounds.maxX - bounds.minX + padding * 2;
    const height = bounds.maxY - bounds.minY + padding * 2;

    // Determine plan to decide whether to apply watermark
    const features = await this.planLimitService.getFeatures(userId);
    const needsWatermark = !features.customBranding;

    // Generate SVG
    // Use the same full-fidelity renderer as PNG/PDF; styles are inline for portability.
    void includeStyles;
    let svg = renderCanvasToSvg(canvas.nodes ?? [], canvas.edges ?? [], {
      mode: 'export',
      width: Math.max(width, 160),
      height: Math.max(height, 160),
      background: includeBackground ? '#f8f9fa' : 'transparent',
      watermark: needsWatermark ? ExportService.WATERMARK_TEXT : undefined,
    });
    if (!addViewBox) svg = svg.replace(/ viewBox="[^"]*"/, '');

    if (minify) {
      svg = svg.replace(/\n\s*/g, '').replace(/>\s+</g, '><');
    }

    const buffer = Buffer.from(svg, 'utf-8');
    const filename = this.sanitizeFilename(canvas.name) + '.svg';

    let metadata: Awaited<ReturnType<typeof this.storageService.uploadBuffer>>;
    let url: string;
    try {
      metadata = await this.storageService.uploadBuffer(buffer, {
        directory: 'exports',
        filename: `${canvasId}-${Date.now()}.svg`,
        contentType: 'image/svg+xml',
        expiresIn: 86400,
      });
      url = await this.storageService.getDownloadUrl(metadata.key, {
        expiresIn: 3600,
        downloadFilename: filename,
      });
    } catch (error) {
      this.logger.error(
        `SVG export storage failed for canvas ${canvasId}: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadRequestException('파일 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    }

    return {
      url,
      filename,
      size: metadata.size,
      format: ExportFormat.SVG,
      mimeType: 'image/svg+xml',
      expiresAt: metadata.expiresAt!,
      canvasId,
      canvasName: canvas.name,
    };
  }

  /**
   * Export canvas to PDF
   * @param canvasId - Canvas ID to export
   * @param userId - User ID for permission check
   * @param options - PDF export options
   * @returns Export result with download URL
   */
  async exportToPDF(
    canvasId: string,
    userId: string,
    options: PdfExportSettings = {},
  ): Promise<ExportResultDto> {
    this.logger.debug(`Exporting canvas ${canvasId} to PDF`);

    const canvas = await this.getCanvasForExport(canvasId, userId);
    const {
      pageSize = 'A4',
      orientation = 'landscape',
      includeTitle = true,
      includeMetadata = true,
      quality = 90,
    } = options;

    // Determine plan to decide whether to apply watermark
    const features = await this.planLimitService.getFeatures(userId);
    const needsWatermark = !features.customBranding;

    // Generate PDF
    // Note: In production, this would use puppeteer, pdfkit, or similar
    const pdfBuffer = await this.generatePdfFromCanvas(canvas, {
      pageSize,
      orientation,
      includeTitle,
      includeMetadata,
      quality,
      needsWatermark,
    });

    const filename = this.sanitizeFilename(canvas.name) + '.pdf';

    let metadata: Awaited<ReturnType<typeof this.storageService.uploadBuffer>>;
    let url: string;
    try {
      metadata = await this.storageService.uploadBuffer(pdfBuffer, {
        directory: 'exports',
        filename: `${canvasId}-${Date.now()}.pdf`,
        contentType: 'application/pdf',
        expiresIn: 86400,
      });
      url = await this.storageService.getDownloadUrl(metadata.key, {
        expiresIn: 3600,
        downloadFilename: filename,
      });
    } catch (error) {
      this.logger.error(
        `PDF export storage failed for canvas ${canvasId}: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadRequestException('파일 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    }

    return {
      url,
      filename,
      size: metadata.size,
      format: ExportFormat.PDF,
      mimeType: 'application/pdf',
      expiresAt: metadata.expiresAt!,
      canvasId,
      canvasName: canvas.name,
    };
  }

  /**
   * Get export preview (thumbnail)
   * @param canvasId - Canvas ID
   * @param userId - User ID for permission check
   * @returns Preview information
   */
  async getExportPreview(canvasId: string, userId: string): Promise<ExportPreviewDto> {
    this.logger.debug(`Generating export preview for canvas ${canvasId}`);

    const canvas = await this.getCanvasForExport(canvasId, userId);

    // Generate thumbnail (previews never carry watermarks)
    const thumbnailBuffer = await this.renderCanvasToPng(canvas, {
      width: 400,
      height: 300,
      background: '#ffffff',
      pixelRatio: 1,
      needsWatermark: false,
    });

    const metadata = await this.storageService.uploadBuffer(thumbnailBuffer, {
      directory: 'thumbnails',
      filename: `${canvasId}-preview-${Date.now()}.png`,
      contentType: 'image/png',
      expiresIn: 3600, // 1 hour for previews
    });

    const thumbnailUrl = await this.storageService.getDownloadUrl(metadata.key, {
      expiresIn: 3600,
    });

    return {
      thumbnailUrl,
      width: 400,
      height: 300,
      size: metadata.size,
      generatedAt: new Date(),
    };
  }

  /**
   * Get user's export settings for a canvas
   * @param canvasId - Canvas ID
   * @param userId - User ID
   * @returns All export settings for the canvas
   */
  async getExportSettings(canvasId: string, userId: string): Promise<AllExportSettingsResponseDto> {
    this.logger.debug(`Getting export settings for canvas ${canvasId}`);

    // Verify canvas access
    await this.getCanvasForExport(canvasId, userId);

    const settings = await this.exportSettingsRepository.findAll({
      where: { canvasId, userId },
    });

    const result: AllExportSettingsResponseDto = { canvasId };

    for (const setting of settings) {
      const response = this.mapToSettingsResponse(setting);
      switch (setting.format) {
        case ExportFormat.PNG:
          result.png = response;
          break;
        case ExportFormat.PDF:
          result.pdf = response;
          break;
        case ExportFormat.SVG:
          result.svg = response;
          break;
        case ExportFormat.JSON:
          result.json = response;
          break;
      }
    }

    return result;
  }

  /**
   * Save user's export settings for a canvas
   * @param canvasId - Canvas ID
   * @param userId - User ID
   * @param dto - Settings to save
   * @returns Saved settings
   */
  async saveExportSettings(
    canvasId: string,
    userId: string,
    dto: SaveExportSettingsDto,
  ): Promise<ExportSettingsResponseDto> {
    this.logger.debug(`Saving export settings for canvas ${canvasId}`);

    // Verify canvas access
    await this.getCanvasForExport(canvasId, userId);

    // Get settings data based on format
    let settingsData: ExportSettingsData = {};
    switch (dto.format) {
      case ExportFormat.PNG:
        settingsData = dto.pngSettings || {};
        break;
      case ExportFormat.PDF:
        settingsData = dto.pdfSettings || {};
        break;
      case ExportFormat.SVG:
        settingsData = dto.svgSettings || {};
        break;
      case ExportFormat.JSON:
        settingsData = dto.jsonSettings || {};
        break;
    }

    // Wrap in a transaction so that the isDefault unset + save are atomic,
    // preventing two concurrent requests from both setting isDefault = true.
    const saved = await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(ExportSettings);

      let settings = await repo.findOne({
        where: { canvasId, userId, format: dto.format },
      });

      if (settings) {
        settings.settings = settingsData;
        settings.isDefault = dto.isDefault ?? settings.isDefault;
      } else {
        settings = repo.create({
          canvasId,
          userId,
          format: dto.format,
          settings: settingsData,
          isDefault: dto.isDefault ?? false,
        });
      }

      // If setting as default, unset all other defaults for this format/user first
      if (dto.isDefault) {
        await repo.update({ userId, format: dto.format, isDefault: true }, { isDefault: false });
      }

      return repo.save(settings);
    });

    this.logger.log(`Export settings saved for canvas ${canvasId}, format: ${dto.format}`);

    return this.mapToSettingsResponse(saved);
  }

  // ==================== Private Methods ====================

  /**
   * Validate PNG export dimensions to prevent memory exhaustion
   * @param width - Target width in pixels
   * @param height - Target height in pixels
   * @param pixelRatio - Device pixel ratio multiplier
   * @throws BadRequestException if dimensions exceed limits
   */
  private validatePngDimensions(width: number, height: number, pixelRatio: number): void {
    const effectiveWidth = width * pixelRatio;
    const effectiveHeight = height * pixelRatio;
    const totalPixels = effectiveWidth * effectiveHeight;

    if (effectiveWidth > this.MAX_PNG_DIMENSION || effectiveHeight > this.MAX_PNG_DIMENSION) {
      throw new BadRequestException(
        `Image dimensions exceed maximum allowed size. ` +
          `Maximum dimension is ${this.MAX_PNG_DIMENSION}px. ` +
          `Requested: ${effectiveWidth}x${effectiveHeight}px (with pixel ratio ${pixelRatio})`,
      );
    }

    if (totalPixels > this.MAX_PNG_PIXELS) {
      const maxMegapixels = (this.MAX_PNG_PIXELS / 1_000_000).toFixed(0);
      const requestedMegapixels = (totalPixels / 1_000_000).toFixed(2);
      throw new BadRequestException(
        `Image size exceeds maximum allowed pixels. ` +
          `Maximum is ${maxMegapixels} megapixels. ` +
          `Requested: ${requestedMegapixels} megapixels`,
      );
    }
  }

  private async getCanvasForExport(canvasId: string, userId: string): Promise<Canvas> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    // Check access permission
    if (!(await this.permissionService.checkCanvasPermission(userId, canvasId, CanvasPermissionRole.VIEWER))) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    return canvas;
  }

  private sanitizeFilename(name: string): string {
    return name
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/\s+/g, '_')
      .slice(0, 100);
  }

  private calculateCanvasBounds(nodes: CanvasNode[]): {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } {
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + node.width);
      maxY = Math.max(maxY, node.y + node.height);
    }

    return { minX, minY, maxX, maxY };
  }

  /**
   * Escape XML/SVG special characters to prevent XSS attacks
   * Handles: basic XML entities, control characters, CDATA injection, and script-related content
   * @param text - Raw text to escape
   * @returns Safely escaped text for SVG content
   */
  private escapeXml(text: string): string {
    if (!text) return '';

    return (
      text
        // Remove control characters (except tab, newline, carriage return)
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        // Escape CDATA section markers to prevent CDATA injection
        .replace(/\]\]>/g, ']]&gt;')
        .replace(/<!\[CDATA\[/gi, '&lt;![CDATA[')
        // Standard XML entity escaping
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        // Remove potential script/event handler injection patterns
        .replace(/javascript:/gi, '')
        .replace(/on\w+\s*=/gi, '')
    );
  }

  /**
   * Render canvas nodes/edges to a real PNG using svg-renderer + Sharp.
   * Optionally composites the 'Made with D-Sket Canvas' watermark for Free plan users.
   */
  private async renderCanvasToPng(
    canvas: Canvas,
    options: {
      width: number;
      height: number;
      background: string;
      pixelRatio: number;
      needsWatermark: boolean;
    },
  ): Promise<Buffer> {
    const { width, height, pixelRatio, needsWatermark, background } = options;
    const finalW = Math.round(width * pixelRatio);
    const finalH = Math.round(height * pixelRatio);

    // #465: Double-check effective dimensions before passing to Sharp.
    // validatePngDimensions already guards against user input; this catches
    // programmatic callers (e.g. PDF pipeline) that bypass the user-facing path.
    if (
      finalW <= 0 ||
      finalH <= 0 ||
      finalW > this.MAX_PNG_DIMENSION ||
      finalH > this.MAX_PNG_DIMENSION ||
      finalW * finalH > this.MAX_PNG_PIXELS
    ) {
      throw new BadRequestException(
        `PNG render dimensions out of bounds: ${finalW}x${finalH}. ` +
          `Max dimension: ${this.MAX_PNG_DIMENSION}px, max pixels: ${this.MAX_PNG_PIXELS / 1_000_000}MP.`,
      );
    }

    // Use svg-renderer to produce canvas SVG then resize with Sharp
    const svg = renderCanvasToSvg(canvas.nodes ?? [], canvas.edges ?? [], {
      mode: 'export', width: finalW, height: finalH, background,
    });

    let pngBuffer: Buffer;
    try {
      let pipeline = sharp(Buffer.from(svg)).resize(finalW, finalH, { fit: 'contain' });

      if (needsWatermark) {
        // Composite watermark text via SVG overlay (bottom-right corner)
        const wmSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${finalW}" height="${finalH}">
  <text x="${finalW - 12}" y="${finalH - 8}"
    text-anchor="end"
    font-family="Arial,Helvetica,sans-serif"
    font-size="${Math.max(11, Math.round(finalH * 0.018))}"
    fill="rgba(0,0,0,0.28)">${ExportService.WATERMARK_TEXT}</text>
</svg>`;
        pipeline = pipeline.composite([{ input: Buffer.from(wmSvg), top: 0, left: 0 }]);
      }

      pngBuffer = await pipeline.png({ quality: 80 }).toBuffer();
    } catch (sharpErr) {
      // #357 #465: Sharp errors (OOM, corrupt SVG, unsupported op) must not bubble as 500
      this.logger.error(
        `Sharp PNG render failed for canvas ${canvas.id} at ${finalW}x${finalH}: ${sharpErr instanceof Error ? sharpErr.message : sharpErr}`,
      );
      throw new BadRequestException(
        'PNG 이미지 생성에 실패했습니다. 캔버스 크기를 줄이거나 잠시 후 다시 시도해 주세요.',
      );
    }

    return pngBuffer;
  }

  /**
   * Render canvas to PDF: generate PNG first, then embed in PDF via pdfkit
   */
  private async generatePdfFromCanvas(
    canvas: Canvas,
    options: {
      pageSize: string;
      orientation: string;
      includeTitle: boolean;
      includeMetadata: boolean;
      quality: number;
      needsWatermark: boolean;
    },
  ): Promise<Buffer> {
    const { pageSize, orientation, includeTitle, includeMetadata, needsWatermark } = options;
    const isLandscape = orientation === 'landscape';

    // Page dimensions (points, 72 per inch)
    const defaultPageSize: [number, number] = [595.28, 841.89];
    const pageSizes: Record<string, [number, number]> = {
      A4: [595.28, 841.89],
      A3: [841.89, 1190.55],
      Letter: [612, 792],
    };
    const [baseW, baseH] = pageSizes[pageSize] ?? defaultPageSize;
    const pageW = isLandscape ? baseH : baseW;
    const pageH = isLandscape ? baseW : baseH;

    // Render canvas to PNG for embedding
    const pngBuffer = await this.renderCanvasToPng(canvas, {
      width: Math.round(pageW * 2),
      height: Math.round(pageH * 2),
      background: '#ffffff',
      pixelRatio: 1,
      // PDF adds its own page watermark; keep the embedded diagram unbranded.
      needsWatermark: false,
    });

    // Build PDF with pdfkit
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: [pageW, pageH],
        margin: 0,
        info: {
          Title: canvas.name,
          Creator: 'D-Sket',
          Producer: 'D-Sket Canvas Export',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // #358: pdfkit synchronous operations (text, image, end) can throw — wrap in try-catch
      try {
        const margin = 40;

        // Title
        if (includeTitle) {
          doc
            .fontSize(18)
            .fillColor('#1e1e2e')
            .text(canvas.name, margin, margin, {
              width: pageW - margin * 2,
              ellipsis: true,
            });
        }

        // Canvas image
        const imgY = includeTitle ? margin + 30 : margin;
        const imgW = pageW - margin * 2;
        const imgH = pageH - imgY - margin - (includeMetadata ? 30 : 0) - 20; // reserve space for watermark
        doc.image(pngBuffer, margin, imgY, {
          width: imgW,
          height: imgH,
          fit: [imgW, imgH],
          align: 'center',
          valign: 'center',
        });

        // Metadata footer
        if (includeMetadata) {
          const metaY = pageH - margin - 40;
          doc
            .fontSize(8)
            .fillColor('#9ca3af')
            .text(
              `Nodes: ${canvas.nodes.length} | Edges: ${canvas.edges.length} | Exported: ${new Date().toISOString().split('T')[0]}`,
              margin,
              metaY,
              { width: pageW - margin * 2 },
            );
        }

        // Watermark
        if (needsWatermark) {
          doc
            .fontSize(10)
            .fillColor('#d1d5db')
            .text(ExportService.WATERMARK_TEXT, margin, pageH - margin - 12, {
              width: pageW - margin * 2,
              align: 'right',
            });
        }

        doc.end();
      } catch (syncErr) {
        reject(syncErr);
      }
    });
  }

  private mapToSettingsResponse(settings: ExportSettings): ExportSettingsResponseDto {
    return {
      id: settings.id,
      canvasId: settings.canvasId,
      userId: settings.userId,
      format: settings.format,
      settings: settings.settings as Record<string, unknown>,
      isDefault: settings.isDefault,
      createdAt: settings.createdAt,
      updatedAt: settings.updatedAt,
    };
  }
}

/** Escape parentheses and backslashes for PDF string literals */
function _pdfEscapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
