import { describe, expect, it, vi } from 'vitest';
const post = vi.hoisted(() => vi.fn().mockResolvedValue({ url: 'synthetic' }));
vi.mock('../client', () => ({ api: { post }, apiRequest: vi.fn() }));
import { exportCanvas } from '../export';

describe('saved PNG output scale', () => {
  it('maps the UI default 2x scale once, without an additional server pixel ratio', async () => {
    await exportCanvas('saved', { format: 'png', png: {
      width: 1920, height: 1080, scale: 2, background: 'white',
    } });
    expect(post).toHaveBeenLastCalledWith('/canvas/saved/export', {
      format: 'png', pngOptions: { width: 1920, height: 1080, scale: 2, background: 'white', pixelRatio: 1 },
    });
  });
  it('keeps the existing server default when no UI PNG options were supplied', async () => {
    await exportCanvas('saved', { format: 'png' });
    expect(post).toHaveBeenLastCalledWith('/canvas/saved/export', { format: 'png' });
  });
});
