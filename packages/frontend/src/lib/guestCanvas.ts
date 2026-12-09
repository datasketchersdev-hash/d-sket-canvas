import type { Viewport } from '@xyflow/react';

import type { CanvasEdge, CanvasNode, CanvasSettings } from '@/types';

export const GUEST_CANVAS_ID = 'guest';
export const GUEST_CANVAS_MAX_NODES = 50;

export interface GuestCanvasDocument {
  id: typeof GUEST_CANVAS_ID;
  name: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
  settings: CanvasSettings;
  updatedAt: string;
}

export function isGuestCanvasId(id: string | undefined): id is typeof GUEST_CANVAS_ID {
  return id === GUEST_CANVAS_ID;
}

export function createDefaultGuestCanvas(): GuestCanvasDocument {
  return {
    id: GUEST_CANVAS_ID,
    name: 'Guest Canvas',
    nodes: [
      {
        id: 'guest-welcome-node',
        type: 'text',
        position: { x: 120, y: 120 },
        data: {
          type: 'text',
          text: 'Start sketching here.\nYour guest canvas is saved on this browser.',
          color: '1',
        },
        width: 280,
        height: 140,
      },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {
      gridEnabled: true,
      snapToGrid: true,
      gridSize: 20,
      showMinimap: false,
    },
    updatedAt: new Date().toISOString(),
  };
}
