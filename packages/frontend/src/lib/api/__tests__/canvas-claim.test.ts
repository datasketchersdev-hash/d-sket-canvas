import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
}));

vi.mock('@/lib/api/client', () => ({
  api: {
    post: mocks.post,
  },
}));

import { claimGuestCanvas } from '@/lib/api/canvas';
import type { CanvasNode } from '@/types';

describe('claimGuestCanvas', () => {
  it('posts a JSON Canvas payload to the claim endpoint', async () => {
    const response = {
      id: 'claimed-canvas-id',
      name: 'Guest Canvas',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: {},
    };
    const node: CanvasNode = {
      id: 'node-1',
      type: 'text',
      position: { x: 10, y: 20 },
      data: { type: 'text', text: 'Hello' },
      width: 200,
      height: 100,
    };

    mocks.post.mockResolvedValue(response);

    await claimGuestCanvas({
      name: 'Guest Canvas',
      nodes: [node],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: {},
    });

    expect(mocks.post).toHaveBeenCalledWith('/canvas/claim', {
      name: 'Guest Canvas',
      nodes: [
        expect.objectContaining({
          id: 'node-1',
          type: 'text',
          x: 10,
          y: 20,
          text: 'Hello',
        }),
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: {},
    });
  });
});
