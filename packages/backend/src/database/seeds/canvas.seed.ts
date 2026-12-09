/**
 * Canvas Seed
 *
 * Creates canvas documents with various configurations for testing.
 * Includes empty canvases, canvases with nodes, and collaboration history.
 */

import { EntityManager } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { BaseSeed, SeedLogger, SeedOptions } from './base-seed';
import {
  Canvas,
  CanvasStatus,
  CanvasNode,
  CanvasEdge,
  CanvasViewport,
  CanvasSettings,
  CanvasHistory,
  CanvasChangeType,
  CanvasSnapshot,
} from '../../entities';
import { getAdminUser } from './user.seed';

/**
 * Default canvas settings
 */
const defaultSettings: CanvasSettings = {
  gridEnabled: true,
  gridSize: 20,
  snapToGrid: false,
  showMinimap: false,
  defaultNodeWidth: 250,
  defaultNodeHeight: 120,
  theme: 'auto',
};

/**
 * Default viewport
 */
const defaultViewport: CanvasViewport = {
  x: 0,
  y: 0,
  zoom: 1,
};

/**
 * Canvas Seed Class
 */
export class CanvasSeed extends BaseSeed {
  readonly name = 'CanvasSeed';
  readonly dependencies = ['UserSeed', 'WorkspaceSeed'];

  private createdCanvasIds: string[] = [];
  private createdHistoryIds: string[] = [];

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    super(logger, options);
  }

  /**
   * Check if canvases already exist
   */
  async shouldSkip(manager: EntityManager): Promise<boolean> {
    const count = await manager.count(Canvas);
    return count > 0;
  }

  /**
   * Run the canvas seed
   */
  async run(manager: EntityManager): Promise<number> {
    let recordCount = 0;

    const admin = await getAdminUser(manager);
    if (!admin) {
      throw new NotFoundException('Admin user not found. Run UserSeed first.');
    }

    // Create empty canvas
    const _emptyCanvas = await this.createEmptyCanvas(manager, admin.id);
    recordCount++;

    // Create canvas with 10 nodes
    const _canvas10 = await this.createCanvasWithNodes(manager, admin.id, 10);
    recordCount++;

    // Create canvas with 100 nodes
    const _canvas100 = await this.createCanvasWithNodes(manager, admin.id, 100);
    recordCount++;

    // Create canvas with 1000 nodes for performance testing
    const _canvas1000 = await this.createCanvasWithNodes(manager, admin.id, 1000);
    recordCount++;

    // Create canvas with collaboration history
    const _collabCanvas = await this.createCanvasWithHistory(manager, admin.id);
    recordCount++;

    // Create public canvas
    const _publicCanvas = await this.createPublicCanvas(manager, admin.id);
    recordCount++;

    // Create flowchart canvas
    const _flowchartCanvas = await this.createFlowchartCanvas(manager, admin.id);
    recordCount++;

    // Create mindmap canvas
    const _mindmapCanvas = await this.createMindmapCanvas(manager, admin.id);
    recordCount++;

    return recordCount;
  }

  /**
   * Create an empty canvas
   */
  private async createEmptyCanvas(manager: EntityManager, ownerId: string): Promise<Canvas> {
    this.verbose('Creating empty canvas');

    const canvas = manager.create(Canvas, {
      name: 'Empty Canvas',
      description: 'An empty canvas for starting fresh',
      ownerId,
      nodes: [],
      edges: [],
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
    });

    const saved = await manager.save(canvas);
    this.createdCanvasIds.push(saved.id);
    return saved;
  }

  /**
   * Create a canvas with specified number of nodes
   */
  private async createCanvasWithNodes(
    manager: EntityManager,
    ownerId: string,
    nodeCount: number,
  ): Promise<Canvas> {
    this.verbose(`Creating canvas with ${nodeCount} nodes`);

    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];

    // Create nodes in a grid layout
    const cols = Math.ceil(Math.sqrt(nodeCount));
    for (let i = 0; i < nodeCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);

      nodes.push({
        id: `node-${i + 1}`,
        type: 'text',
        x: col * 300 + 50,
        y: row * 200 + 50,
        width: 250,
        height: 120,
        text: `Node ${i + 1}`,
        color: String((i % 6) + 1) as '1' | '2' | '3' | '4' | '5' | '6',
      });
    }

    // Create edges connecting sequential nodes
    for (let i = 0; i < Math.min(nodeCount - 1, 50); i++) {
      edges.push({
        id: `edge-${i + 1}`,
        fromNode: `node-${i + 1}`,
        toNode: `node-${i + 2}`,
        toEnd: 'arrow',
      });
    }

    const canvas = manager.create(Canvas, {
      name: `Canvas with ${nodeCount} Nodes`,
      description: `A canvas containing ${nodeCount} nodes for testing`,
      ownerId,
      nodes,
      edges,
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
    });

    const saved = await manager.save(canvas);
    this.createdCanvasIds.push(saved.id);
    return saved;
  }

  /**
   * Create a canvas with collaboration history
   */
  private async createCanvasWithHistory(manager: EntityManager, ownerId: string): Promise<Canvas> {
    this.verbose('Creating canvas with collaboration history');

    const nodes: CanvasNode[] = [
      {
        id: 'node-1',
        type: 'text',
        x: 100,
        y: 100,
        width: 250,
        height: 120,
        text: 'Original Node',
        color: '1',
      },
    ];

    const canvas = manager.create(Canvas, {
      name: 'Canvas with History',
      description: 'A canvas with version history',
      ownerId,
      nodes,
      edges: [],
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
      version: 5,
    });

    const savedCanvas = await manager.save(canvas);
    this.createdCanvasIds.push(savedCanvas.id);

    // Create version history
    const historyVersions = [
      {
        version: 1,
        nodes: [],
        changeType: CanvasChangeType.CREATE,
        summary: 'Canvas created',
      },
      {
        version: 2,
        nodes: [
          {
            id: 'node-1',
            type: 'text' as const,
            x: 100,
            y: 100,
            width: 250,
            height: 120,
            text: 'First Node',
          },
        ],
        changeType: CanvasChangeType.UPDATE,
        summary: 'Added first node',
      },
      {
        version: 3,
        nodes: [
          {
            id: 'node-1',
            type: 'text' as const,
            x: 100,
            y: 100,
            width: 250,
            height: 120,
            text: 'First Node',
          },
          {
            id: 'node-2',
            type: 'text' as const,
            x: 400,
            y: 100,
            width: 250,
            height: 120,
            text: 'Second Node',
          },
        ],
        changeType: CanvasChangeType.UPDATE,
        summary: 'Added second node',
      },
      {
        version: 4,
        nodes: [
          {
            id: 'node-1',
            type: 'text' as const,
            x: 100,
            y: 100,
            width: 250,
            height: 120,
            text: 'Updated Node',
          },
          {
            id: 'node-2',
            type: 'text' as const,
            x: 400,
            y: 100,
            width: 250,
            height: 120,
            text: 'Second Node',
          },
        ],
        changeType: CanvasChangeType.UPDATE,
        summary: 'Updated first node text',
      },
      {
        version: 5,
        nodes,
        changeType: CanvasChangeType.UPDATE,
        summary: 'Final update',
      },
    ];

    for (const historyData of historyVersions) {
      const snapshot: CanvasSnapshot = {
        name: savedCanvas.name,
        description: savedCanvas.description,
        // Seed data nodes are already CanvasNode type
        nodes: historyData.nodes,
        edges: [],
        viewport: defaultViewport,
        settings: defaultSettings,
      };

      const history = manager.create(CanvasHistory, {
        canvasId: savedCanvas.id,
        version: historyData.version,
        snapshot,
        changeType: historyData.changeType,
        changedBy: ownerId,
        changeMetadata: {
          summary: historyData.summary,
          source: 'ui',
        },
      });

      const savedHistory = await manager.save(history);
      this.createdHistoryIds.push(savedHistory.id);
    }

    return savedCanvas;
  }

  /**
   * Create a public canvas
   */
  private async createPublicCanvas(manager: EntityManager, ownerId: string): Promise<Canvas> {
    this.verbose('Creating public canvas');

    const nodes: CanvasNode[] = [
      {
        id: 'public-node-1',
        type: 'text',
        x: 100,
        y: 100,
        width: 300,
        height: 150,
        text: 'Welcome to D-Sket Canvas!',
        color: '1',
      },
      {
        id: 'public-node-2',
        type: 'text',
        x: 450,
        y: 100,
        width: 250,
        height: 120,
        text: 'This is a public canvas',
        color: '2',
      },
    ];

    const edges: CanvasEdge[] = [
      {
        id: 'public-edge-1',
        fromNode: 'public-node-1',
        toNode: 'public-node-2',
        toEnd: 'arrow',
      },
    ];

    const canvas = manager.create(Canvas, {
      name: 'Public Demo Canvas',
      description: 'A publicly accessible demo canvas',
      ownerId,
      nodes,
      edges,
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
      isPublic: true,
      publicSlug: 'public-demo',
    });

    const saved = await manager.save(canvas);
    this.createdCanvasIds.push(saved.id);
    return saved;
  }

  /**
   * Create a flowchart canvas
   */
  private async createFlowchartCanvas(manager: EntityManager, ownerId: string): Promise<Canvas> {
    this.verbose('Creating flowchart canvas');

    const nodes: CanvasNode[] = [
      {
        id: 'start',
        type: 'text',
        x: 400,
        y: 50,
        width: 150,
        height: 60,
        text: 'Start',
        color: '3',
      },
      {
        id: 'input',
        type: 'text',
        x: 400,
        y: 150,
        width: 200,
        height: 80,
        text: 'Get Input',
        color: '1',
      },
      {
        id: 'process',
        type: 'text',
        x: 400,
        y: 270,
        width: 200,
        height: 80,
        text: 'Process Data',
        color: '2',
      },
      {
        id: 'decision',
        type: 'text',
        x: 400,
        y: 390,
        width: 200,
        height: 80,
        text: 'Valid?',
        color: '4',
      },
      {
        id: 'success',
        type: 'text',
        x: 200,
        y: 510,
        width: 150,
        height: 60,
        text: 'Success',
        color: '3',
      },
      {
        id: 'error',
        type: 'text',
        x: 600,
        y: 510,
        width: 150,
        height: 60,
        text: 'Error',
        color: '6',
      },
      { id: 'end', type: 'text', x: 400, y: 630, width: 150, height: 60, text: 'End', color: '5' },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'start', toNode: 'input', toEnd: 'arrow' },
      { id: 'e2', fromNode: 'input', toNode: 'process', toEnd: 'arrow' },
      { id: 'e3', fromNode: 'process', toNode: 'decision', toEnd: 'arrow' },
      {
        id: 'e4',
        fromNode: 'decision',
        toNode: 'success',
        toEnd: 'arrow',
        label: 'Yes',
        fromSide: 'left',
      },
      {
        id: 'e5',
        fromNode: 'decision',
        toNode: 'error',
        toEnd: 'arrow',
        label: 'No',
        fromSide: 'right',
      },
      { id: 'e6', fromNode: 'success', toNode: 'end', toEnd: 'arrow' },
      { id: 'e7', fromNode: 'error', toNode: 'end', toEnd: 'arrow' },
    ];

    const canvas = manager.create(Canvas, {
      name: 'Sample Flowchart',
      description: 'A sample flowchart diagram',
      ownerId,
      nodes,
      edges,
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
    });

    const saved = await manager.save(canvas);
    this.createdCanvasIds.push(saved.id);
    return saved;
  }

  /**
   * Create a mindmap canvas
   */
  private async createMindmapCanvas(manager: EntityManager, ownerId: string): Promise<Canvas> {
    this.verbose('Creating mindmap canvas');

    const nodes: CanvasNode[] = [
      {
        id: 'center',
        type: 'text',
        x: 500,
        y: 300,
        width: 200,
        height: 100,
        text: 'D-Sket Canvas',
        color: '1',
      },
      {
        id: 'feature1',
        type: 'text',
        x: 200,
        y: 150,
        width: 180,
        height: 80,
        text: 'AI Generation',
        color: '2',
      },
      {
        id: 'feature2',
        type: 'text',
        x: 800,
        y: 150,
        width: 180,
        height: 80,
        text: 'Collaboration',
        color: '3',
      },
      {
        id: 'feature3',
        type: 'text',
        x: 200,
        y: 450,
        width: 180,
        height: 80,
        text: 'Templates',
        color: '4',
      },
      {
        id: 'feature4',
        type: 'text',
        x: 800,
        y: 450,
        width: 180,
        height: 80,
        text: 'Export',
        color: '5',
      },
      {
        id: 'sub1-1',
        type: 'text',
        x: 50,
        y: 50,
        width: 150,
        height: 60,
        text: 'Flowcharts',
        color: '2',
      },
      {
        id: 'sub1-2',
        type: 'text',
        x: 50,
        y: 200,
        width: 150,
        height: 60,
        text: 'Mindmaps',
        color: '2',
      },
      {
        id: 'sub2-1',
        type: 'text',
        x: 950,
        y: 50,
        width: 150,
        height: 60,
        text: 'Real-time',
        color: '3',
      },
      {
        id: 'sub2-2',
        type: 'text',
        x: 950,
        y: 200,
        width: 150,
        height: 60,
        text: 'Cursors',
        color: '3',
      },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'center', toNode: 'feature1', toEnd: 'none' },
      { id: 'e2', fromNode: 'center', toNode: 'feature2', toEnd: 'none' },
      { id: 'e3', fromNode: 'center', toNode: 'feature3', toEnd: 'none' },
      { id: 'e4', fromNode: 'center', toNode: 'feature4', toEnd: 'none' },
      { id: 'e5', fromNode: 'feature1', toNode: 'sub1-1', toEnd: 'none' },
      { id: 'e6', fromNode: 'feature1', toNode: 'sub1-2', toEnd: 'none' },
      { id: 'e7', fromNode: 'feature2', toNode: 'sub2-1', toEnd: 'none' },
      { id: 'e8', fromNode: 'feature2', toNode: 'sub2-2', toEnd: 'none' },
    ];

    const canvas = manager.create(Canvas, {
      name: 'D-Sket Features Mindmap',
      description: 'A mindmap showing D-Sket Canvas features',
      ownerId,
      nodes,
      edges,
      viewport: defaultViewport,
      settings: defaultSettings,
      status: CanvasStatus.ACTIVE,
    });

    const saved = await manager.save(canvas);
    this.createdCanvasIds.push(saved.id);
    return saved;
  }

  /**
   * Clean up created data
   */
  async cleanup(manager: EntityManager): Promise<void> {
    if (this.createdHistoryIds.length > 0) {
      await manager.delete(CanvasHistory, this.createdHistoryIds);
      this.createdHistoryIds = [];
    }
    if (this.createdCanvasIds.length > 0) {
      await manager.delete(Canvas, this.createdCanvasIds);
      this.createdCanvasIds = [];
    }
  }

  /**
   * Get created canvas IDs
   */
  getCreatedCanvasIds(): string[] {
    return [...this.createdCanvasIds];
  }
}

export default CanvasSeed;
