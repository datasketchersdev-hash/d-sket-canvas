/**
 * Client-side export utilities
 * Handles PNG, SVG, PDF, and JSON export using client-side libraries
 */

// PERF-001: 동적 import — jspdf/html-to-image는 export 시에만 필요
// 정적 import 시 Rollup 공유 헬퍼(_) 문제로 export-libs 청크가 초기 preload에 포함됨
// → 각 export 함수 내에서 필요할 때만 동적 로드
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
type HtmlToImage = typeof import('html-to-image');
import type { Viewport } from '@xyflow/react';
import { trackExport } from '@/lib/analytics';
import type { CanvasNode, CanvasEdge } from '@/types/canvas';
import type {
  ExportOptions,
  ExportResult,
  PngExportOptions,
  SvgExportOptions,
  PdfExportOptions,
  JsonExportOptions,
} from '@/types/export';

/**
 * Get the React Flow viewport element
 */
function getReactFlowViewport(): HTMLElement | null {
  return document.querySelector('.react-flow__viewport');
}

/**
 * Generate filename with timestamp
 */
function generateFilename(format: string): string {
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
  return `canvas-export-${timestamp}.${format}`;
}

/**
 * Create a blob URL from data
 */
function createBlobUrl(data: string | ArrayBuffer, mimeType: string): string {
  const blob = new Blob([data], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * Get file size from data
 */
function getDataSize(data: string | ArrayBuffer): number {
  if (typeof data === 'string') {
    return new Blob([data]).size;
  }
  return data.byteLength;
}

/**
 * Export to PNG using html-to-image
 */
async function exportToPng(options: PngExportOptions): Promise<ExportResult> {
  const viewport = getReactFlowViewport();
  if (!viewport) {
    throw new Error('React Flow viewport element not found');
  }

  // PERF-001: 동적 import — export 시에만 로드
  const htmlToImage = await import('html-to-image');

  const htmlToImageOptions: Parameters<HtmlToImage['toPng']>[1] = {
    width: options.width,
    height: options.height,
    style: {
      transform: `scale(${options.scale})`,
      transformOrigin: 'top left',
      backgroundColor: options.transparent ? 'transparent' : (options.background || '#ffffff'),
    },
    pixelRatio: options.pixelRatio || options.scale,
    backgroundColor: options.transparent ? undefined : (options.background || '#ffffff'),
  };

  const dataUrl = await htmlToImage.toPng(viewport, htmlToImageOptions);
  const base64Data = dataUrl.split(',')[1];
  if (!base64Data) {
    throw new Error('Failed to extract base64 data from PNG');
  }
  const binaryData = atob(base64Data);
  const bytes = new Uint8Array(binaryData.length);
  for (let i = 0; i < binaryData.length; i++) {
    bytes[i] = binaryData.charCodeAt(i);
  }

  const filename = generateFilename('png');
  const url = createBlobUrl(bytes.buffer, 'image/png');
  const size = getDataSize(bytes.buffer);

  return {
    url,
    filename,
    size,
    format: 'png',
    mimeType: 'image/png',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
  };
}

/**
 * Export to SVG using html-to-image (light mode)
 * or custom dark-theme SVG generator (#981).
 */
async function exportToSvg(
  options: SvgExportOptions,
  getCanvasData?: () => { nodes: CanvasNode[]; edges: CanvasEdge[]; viewport?: Viewport },
): Promise<ExportResult> {
  // #981: darkTheme → 커스텀 SVG 생성기 (노드/엣지 데이터 기반)
  if (options.darkTheme) {
    if (!getCanvasData) {
      throw new Error('Dark theme SVG export requires canvas data');
    }
    const canvasData = getCanvasData();
    // PERF-001: 동적 import — export 시에만 로드
    const { generateDarkSvg } = await import('./svg-dark-theme');
    let svgString = generateDarkSvg(canvasData.nodes, canvasData.edges);

    if (options.minify) {
      svgString = svgString.replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim();
    }

    const filename = generateFilename('svg');
    const url = createBlobUrl(svgString, 'image/svg+xml');
    const size = getDataSize(svgString);
    return {
      url, filename, size,
      format: 'svg',
      mimeType: 'image/svg+xml',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  // Light mode: html-to-image DOM capture
  const viewport = getReactFlowViewport();
  if (!viewport) {
    throw new Error('React Flow viewport element not found');
  }

  // PERF-001: 동적 import
  const htmlToImage = await import('html-to-image');

  const htmlToImageOptions: Parameters<HtmlToImage['toSvg']>[1] = {
    style: {
      backgroundColor: options.includeBackground ? '#ffffff' : 'transparent',
    },
  };

  let svgString = await htmlToImage.toSvg(viewport, htmlToImageOptions);

  // Add viewBox if requested
  if (options.addViewBox) {
    const rect = viewport.getBoundingClientRect();
    svgString = svgString.replace(
      '<svg',
      `<svg viewBox="0 0 ${rect.width} ${rect.height}"`
    );
  }

  // Minify SVG if requested
  if (options.minify) {
    svgString = svgString
      .replace(/\s+/g, ' ')
      .replace(/>\s+</g, '><')
      .trim();
  }

  const filename = generateFilename('svg');
  const url = createBlobUrl(svgString, 'image/svg+xml');
  const size = getDataSize(svgString);

  return {
    url,
    filename,
    size,
    format: 'svg',
    mimeType: 'image/svg+xml',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
  };
}

/**
 * Export to PDF using jsPDF
 */
async function exportToPdf(options: PdfExportOptions): Promise<ExportResult> {
  // First, capture as PNG
  const viewport = getReactFlowViewport();
  if (!viewport) {
    throw new Error('React Flow viewport element not found');
  }

  // Calculate dimensions based on page size and orientation
  const pageSizes = {
    a4: { width: 210, height: 297 },
    a3: { width: 297, height: 420 },
    letter: { width: 216, height: 279 },
    legal: { width: 216, height: 356 },
    tabloid: { width: 279, height: 432 },
  };

  const pageSize = pageSizes[options.pageSize];
  const isLandscape = options.orientation === 'landscape';
  const pdfWidth = isLandscape ? pageSize.height : pageSize.width;
  const pdfHeight = isLandscape ? pageSize.width : pageSize.height;
  const margins = options.margins || 20;

  // Available space for content (in mm)
  const contentWidth = pdfWidth - (margins * 2);
  const contentHeight = pdfHeight - (margins * 2);

  // Convert mm to pixels (72 DPI)
  const pxPerMm = 72 / 25.4;
  const imageWidth = contentWidth * pxPerMm;
  const imageHeight = contentHeight * pxPerMm;

  // PERF-001: 동적 import — htmlToImage + jsPDF 병렬 로드
  const [htmlToImage, jsPDFModule] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);
  const JsPDF = jsPDFModule.jsPDF ?? (jsPDFModule as typeof jsPDFModule & { default: typeof jsPDFModule.jsPDF }).default;

  // Capture PNG with calculated dimensions
  const dataUrl = await htmlToImage.toPng(viewport, {
    width: imageWidth,
    height: imageHeight,
    style: {
      transform: 'scale(1)',
      transformOrigin: 'top left',
    },
    pixelRatio: options.quality || 1,
  });

  // Create PDF
  const pdf = new JsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: options.pageSize,
  });

  // Add title if requested
  if (options.includeTitle) {
    pdf.setFontSize(16);
    pdf.text('Canvas Export', margins, margins);
    
    // Adjust content position if title is included
    const titleHeight = 10;
    pdf.addImage(
      dataUrl,
      'PNG',
      margins,
      margins + titleHeight,
      contentWidth,
      contentHeight - titleHeight
    );
  } else {
    pdf.addImage(dataUrl, 'PNG', margins, margins, contentWidth, contentHeight);
  }

  // Add metadata if requested
  if (options.includeMetadata) {
    pdf.setProperties({
      title: 'Canvas Export',
      subject: 'Exported from D-Sket Canvas',
      creator: 'D-Sket Canvas',
      keywords: 'canvas, export, diagram',
    });
  }

  const pdfArrayBuffer = pdf.output('arraybuffer');
  const filename = generateFilename('pdf');
  const url = createBlobUrl(pdfArrayBuffer, 'application/pdf');
  const size = getDataSize(pdfArrayBuffer);

  return {
    url,
    filename,
    size,
    format: 'pdf',
    mimeType: 'application/pdf',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
  };
}

/**
 * Export to JSON using React Flow data
 */
interface CanvasExportData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport?: Viewport;
  metadata?: { exportedAt: string; version: string; nodeCount: number; edgeCount: number };
}

async function exportToJson(
  options: JsonExportOptions,
  getCanvasData: () => { nodes: CanvasNode[]; edges: CanvasEdge[]; viewport?: Viewport }
): Promise<ExportResult> {
  const canvasData = getCanvasData();

  const exportData: CanvasExportData = {
    nodes: canvasData.nodes,
    edges: canvasData.edges,
  };

  // Include viewport if requested
  if (options.includeViewport && canvasData.viewport) {
    exportData.viewport = canvasData.viewport;
  }

  // Include metadata if requested
  if (options.includeMetadata) {
    exportData.metadata = {
      exportedAt: new Date().toISOString(),
      version: options.formatVersion || '1.0',
      nodeCount: canvasData.nodes.length,
      edgeCount: canvasData.edges.length,
    };
  }

  const jsonString = options.prettyPrint
    ? JSON.stringify(exportData, null, 2)
    : JSON.stringify(exportData);

  const filename = generateFilename('json');
  const url = createBlobUrl(jsonString, 'application/json');
  const size = getDataSize(jsonString);

  return {
    url,
    filename,
    size,
    format: 'json',
    mimeType: 'application/json',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
  };
}

/**
 * Main client-side export function
 */
export async function exportCanvasClientSide(
  options: ExportOptions,
  getCanvasData?: () => { nodes: CanvasNode[]; edges: CanvasEdge[]; viewport?: Viewport }
): Promise<ExportResult> {
  let result: ExportResult;

  switch (options.format) {
    case 'png': {
      if (!options.png) {
        throw new Error('PNG export options are required');
      }
      result = await exportToPng(options.png);
      break;
    }

    case 'svg': {
      if (!options.svg) {
        throw new Error('SVG export options are required');
      }
      result = await exportToSvg(options.svg, getCanvasData);
      break;
    }

    case 'pdf': {
      if (!options.pdf) {
        throw new Error('PDF export options are required');
      }
      result = await exportToPdf(options.pdf);
      break;
    }

    case 'json': {
      if (!options.json) {
        throw new Error('JSON export options are required');
      }
      if (!getCanvasData) {
        throw new Error('Canvas data getter function is required for JSON export');
      }
      result = await exportToJson(options.json, getCanvasData);
      break;
    }

    default:
      throw new Error(`Unsupported export format: ${options.format}`);
  }

  trackExport(options.format as 'png' | 'svg' | 'pdf' | 'json');
  return result;
}

/**
 * Clean up blob URL
 */
export function cleanupBlobUrl(url: string): void {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export default {
  exportCanvasClientSide,
  cleanupBlobUrl,
};