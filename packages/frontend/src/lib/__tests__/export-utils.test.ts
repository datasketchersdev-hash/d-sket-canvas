/**
 * Client-side export utilities tests
 */

import { describe, it, expect, vi } from 'vitest';

// Mock html-to-image
vi.mock('html-to-image', () => ({
  toPng: vi.fn(() => Promise.resolve('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')),
  toSvg: vi.fn(() => Promise.resolve('<svg><rect width="100" height="100"/></svg>')),
}));

// Mock jsPDF
vi.mock('jspdf', () => ({
  __esModule: true,
  default: vi.fn(() => ({
    output: vi.fn(() => new ArrayBuffer(1000)),
    addImage: vi.fn(),
    text: vi.fn(),
    setFontSize: vi.fn(),
    setProperties: vi.fn(),
  })),
}));

// Mock DOM
Object.defineProperty(document, 'querySelector', {
  value: vi.fn(() => ({
    getBoundingClientRect: () => ({ width: 800, height: 600 }),
  })),
  writable: true,
});

Object.defineProperty(global, 'atob', {
  value: vi.fn(() => 'decoded'),
  writable: true,
});

Object.defineProperty(global, 'URL', {
  value: {
    createObjectURL: vi.fn(() => 'blob:http://localhost/test'),
    revokeObjectURL: vi.fn(),
  },
  writable: true,
});

import { exportCanvasClientSide, cleanupBlobUrl } from '../export-utils';

describe('exportCanvasClientSide', () => {
  it('should be defined', () => {
    expect(exportCanvasClientSide).toBeDefined();
    expect(cleanupBlobUrl).toBeDefined();
  });

  it('should throw error for unsupported format', async () => {
    await expect(
      exportCanvasClientSide({ format: 'unsupported' as any })
    ).rejects.toThrow('Unsupported export format');
  });

  it('should throw error when PNG options are missing', async () => {
    await expect(
      exportCanvasClientSide({ format: 'png' })
    ).rejects.toThrow('PNG export options are required');
  });

  it('should throw error when no React Flow viewport found', async () => {
    // eslint-disable-next-line deprecation/deprecation -- vi.mocked의 overload 추론이 deprecated 시그니처와 매칭됨; 테스트 mocking 정상 동작
    vi.mocked(document.querySelector).mockReturnValue(null);
    
    await expect(
      exportCanvasClientSide({
        format: 'png',
        png: { width: 800, height: 600, scale: 1, transparent: false }
      })
    ).rejects.toThrow('React Flow viewport element not found');
  });

  it('should export JSON successfully', async () => {
    const getCanvasData = vi.fn(() => ({
      nodes: [{ id: '1', type: 'default' }],
      edges: [{ id: 'e1', source: '1', target: '2' }],
      viewport: { x: 0, y: 0, zoom: 1 }
    }));

    const result = await exportCanvasClientSide({
      format: 'json',
      json: { includeMetadata: true, prettyPrint: true }
    }, getCanvasData);

    expect(result.format).toBe('json');
    expect(result.mimeType).toBe('application/json');
    expect(result.url).toBe('blob:http://localhost/test');
    expect(result.filename).toMatch(/canvas-export-.*\.json/);
  });
});

describe('cleanupBlobUrl', () => {
  it('should revoke blob URLs', () => {
    cleanupBlobUrl('blob:http://localhost/test');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/test');
  });

  it('should not revoke non-blob URLs', () => {
    cleanupBlobUrl('https://example.com/test');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});