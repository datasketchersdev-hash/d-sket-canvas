/**
 * Canvas Factory
 *
 * Factory functions for creating Canvas entities with nodes and edges.
 * Supports various canvas configurations for different test scenarios.
 */

import { v4 as uuidv4 } from 'uuid';
import {
  Canvas,
  CanvasStatus,
  CanvasNode,
  CanvasEdge,
  CanvasViewport,
  CanvasSettings,
} from '../../src/entities';

/**
 * Default viewport configuration
 */
const defaultViewport: CanvasViewport = {
  x: 0,
  y: 0,
  zoom: 1,
};

/**
 * Default canvas settings
 */
const defaultSettings: CanvasSettings = {
  gridEnabled: true,
  gridSize: 20,
  snapToGrid: false,
  showMinimap: true,
  defaultNodeWidth: 250,
  defaultNodeHeight: 120,
  theme: 'auto',
};

/**
 * Node color palette (JSON Canvas spec)
 */
const NODE_COLORS = ['1', '2', '3', '4', '5', '6'] as const;

/**
 * Create a basic canvas node
 */
export const createNode = (overrides?: Partial<CanvasNode>): CanvasNode => {
  return {
    id: overrides?.id ?? `node-${uuidv4().slice(0, 8)}`,
    type: overrides?.type ?? 'text',
    x: overrides?.x ?? Math.floor(Math.random() * 1000),
    y: overrides?.y ?? Math.floor(Math.random() * 1000),
    width: overrides?.width ?? 250,
    height: overrides?.height ?? 120,
    text: overrides?.text,
    color: overrides?.color,
    file: overrides?.file,
    url: overrides?.url,
    label: overrides?.label,
    subpath: overrides?.subpath,
    background: overrides?.background,
    backgroundStyle: overrides?.backgroundStyle,
  };
};

/**
 * Create a text node
 */
export const createTextNode = (text: string, overrides?: Partial<CanvasNode>): CanvasNode => {
  return createNode({
    type: 'text',
    text,
    ...overrides,
  });
};

/**
 * Create a file node
 */
export const createFileNode = (file: string, overrides?: Partial<CanvasNode>): CanvasNode => {
  return createNode({
    type: 'file',
    file,
    ...overrides,
  });
};

/**
 * Create a link node
 */
export const createLinkNode = (url: string, overrides?: Partial<CanvasNode>): CanvasNode => {
  return createNode({
    type: 'link',
    url,
    ...overrides,
  });
};

/**
 * Create a group node
 */
export const createGroupNode = (label: string, overrides?: Partial<CanvasNode>): CanvasNode => {
  return createNode({
    type: 'group',
    label,
    width: overrides?.width ?? 400,
    height: overrides?.height ?? 300,
    ...overrides,
  });
};

/**
 * Create a canvas edge
 */
export const createEdge = (
  fromNode: string,
  toNode: string,
  overrides?: Partial<CanvasEdge>,
): CanvasEdge => {
  return {
    id: overrides?.id ?? `edge-${uuidv4().slice(0, 8)}`,
    fromNode,
    toNode,
    fromSide: overrides?.fromSide,
    toSide: overrides?.toSide,
    fromEnd: overrides?.fromEnd,
    toEnd: overrides?.toEnd ?? 'arrow',
    color: overrides?.color,
    label: overrides?.label,
  };
};

/**
 * Create a basic canvas entity
 */
export const createCanvas = (overrides?: Partial<Canvas>): Canvas => {
  const canvas = new Canvas();

  canvas.id = overrides?.id ?? uuidv4();
  canvas.name = overrides?.name ?? `Test Canvas ${Date.now()}`;
  canvas.description = overrides?.description ?? 'Test canvas description';
  canvas.ownerId = overrides?.ownerId ?? uuidv4();
  canvas.folderId = overrides?.folderId ?? null;
  canvas.position = overrides?.position ?? 0;
  canvas.nodes = overrides?.nodes ?? [];
  canvas.edges = overrides?.edges ?? [];
  canvas.viewport = overrides?.viewport ?? { ...defaultViewport };
  canvas.settings = overrides?.settings ?? { ...defaultSettings };
  canvas.status = overrides?.status ?? CanvasStatus.ACTIVE;
  canvas.isPublic = overrides?.isPublic ?? false;
  canvas.publicSlug = overrides?.publicSlug ?? null;
  canvas.thumbnailUrl = overrides?.thumbnailUrl ?? null;
  canvas.version = overrides?.version ?? 1;
  canvas.lastSyncedAt = overrides?.lastSyncedAt ?? null;
  canvas.createdAt = overrides?.createdAt ?? new Date();
  canvas.updatedAt = overrides?.updatedAt ?? new Date();

  return canvas;
};

/**
 * Create a canvas with a specified number of nodes
 */
export const createCanvasWithNodes = (nodeCount: number, overrides?: Partial<Canvas>): Canvas => {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];

  // Create nodes in a grid layout
  for (let i = 0; i < nodeCount; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);

    nodes.push(
      createTextNode(`Node ${i + 1}`, {
        id: `node-${i + 1}`,
        x: col * 300 + 50,
        y: row * 200 + 50,
        color: NODE_COLORS[i % NODE_COLORS.length],
      }),
    );
  }

  // Create edges connecting sequential nodes
  for (let i = 0; i < nodeCount - 1; i++) {
    edges.push(
      createEdge(`node-${i + 1}`, `node-${i + 2}`, {
        id: `edge-${i + 1}`,
      }),
    );
  }

  return createCanvas({
    nodes,
    edges,
    ...overrides,
  });
};

/**
 * Create a complex canvas with groups, layers, and various node types
 */
export const createComplexCanvas = (overrides?: Partial<Canvas>): Canvas => {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];

  // Create groups
  const group1 = createGroupNode('Input Layer', {
    id: 'group-input',
    x: 50,
    y: 50,
    width: 500,
    height: 300,
    color: '1',
  });

  const group2 = createGroupNode('Processing Layer', {
    id: 'group-processing',
    x: 600,
    y: 50,
    width: 500,
    height: 300,
    color: '2',
  });

  const group3 = createGroupNode('Output Layer', {
    id: 'group-output',
    x: 1150,
    y: 50,
    width: 500,
    height: 300,
    color: '3',
  });

  nodes.push(group1, group2, group3);

  // Create nodes within groups
  const inputNodes = ['Data Source', 'API Input', 'File Upload'].map((text, i) =>
    createTextNode(text, {
      id: `input-${i + 1}`,
      x: 100 + i * 150,
      y: 150,
      color: '1',
    }),
  );

  const processingNodes = ['Validate', 'Transform', 'Aggregate'].map((text, i) =>
    createTextNode(text, {
      id: `process-${i + 1}`,
      x: 650 + i * 150,
      y: 150,
      color: '2',
    }),
  );

  const outputNodes = ['Database', 'Cache', 'Response'].map((text, i) =>
    createTextNode(text, {
      id: `output-${i + 1}`,
      x: 1200 + i * 150,
      y: 150,
      color: '3',
    }),
  );

  nodes.push(...inputNodes, ...processingNodes, ...outputNodes);

  // Create edges between layers
  inputNodes.forEach((_, i) => {
    edges.push(
      createEdge(`input-${i + 1}`, `process-${Math.min(i + 1, 3)}`, {
        id: `edge-input-${i + 1}`,
        fromSide: 'right',
        toSide: 'left',
      }),
    );
  });

  processingNodes.forEach((_, i) => {
    edges.push(
      createEdge(`process-${i + 1}`, `output-${Math.min(i + 1, 3)}`, {
        id: `edge-process-${i + 1}`,
        fromSide: 'right',
        toSide: 'left',
      }),
    );
  });

  // Add link and file nodes
  nodes.push(
    createLinkNode('https://docs.example.com', {
      id: 'link-docs',
      x: 100,
      y: 400,
    }),
    createFileNode('/diagrams/architecture.svg', {
      id: 'file-diagram',
      x: 400,
      y: 400,
    }),
  );

  return createCanvas({
    name: 'Complex Canvas',
    description: 'A complex canvas with multiple layers and node types',
    nodes,
    edges,
    ...overrides,
  });
};

/**
 * Create an empty canvas
 */
export const createEmptyCanvas = (overrides?: Partial<Canvas>): Canvas => {
  return createCanvas({
    name: 'Empty Canvas',
    nodes: [],
    edges: [],
    ...overrides,
  });
};

/**
 * Create a public canvas with a slug
 */
export const createPublicCanvas = (overrides?: Partial<Canvas>): Canvas => {
  const slug = `public-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return createCanvas({
    isPublic: true,
    publicSlug: slug,
    ...overrides,
  });
};

/**
 * Create an archived canvas
 */
export const createArchivedCanvas = (overrides?: Partial<Canvas>): Canvas => {
  return createCanvas({
    status: CanvasStatus.ARCHIVED,
    ...overrides,
  });
};

/**
 * Create multiple canvases
 */
export const createCanvases = (
  count: number,
  ownerId?: string,
  overrides?: Partial<Canvas>,
): Canvas[] => {
  const owner = ownerId ?? uuidv4();
  return Array.from({ length: count }, (_, index) =>
    createCanvas({
      ownerId: owner,
      name: `Canvas ${index + 1}`,
      position: index,
      ...overrides,
    }),
  );
};

/**
 * Create a flowchart canvas
 */
export const createFlowchartCanvas = (overrides?: Partial<Canvas>): Canvas => {
  const nodes: CanvasNode[] = [
    createTextNode('Start', { id: 'start', x: 400, y: 50, color: '3' }),
    createTextNode('Input', { id: 'input', x: 400, y: 150, color: '1' }),
    createTextNode('Process', { id: 'process', x: 400, y: 250, color: '2' }),
    createTextNode('Decision', { id: 'decision', x: 400, y: 350, color: '4' }),
    createTextNode('Output A', { id: 'output-a', x: 250, y: 450, color: '5' }),
    createTextNode('Output B', { id: 'output-b', x: 550, y: 450, color: '5' }),
    createTextNode('End', { id: 'end', x: 400, y: 550, color: '6' }),
  ];

  const edges: CanvasEdge[] = [
    createEdge('start', 'input'),
    createEdge('input', 'process'),
    createEdge('process', 'decision'),
    createEdge('decision', 'output-a', { label: 'Yes', fromSide: 'left' }),
    createEdge('decision', 'output-b', { label: 'No', fromSide: 'right' }),
    createEdge('output-a', 'end', { toSide: 'left' }),
    createEdge('output-b', 'end', { toSide: 'right' }),
  ];

  return createCanvas({
    name: 'Flowchart',
    description: 'A basic flowchart template',
    nodes,
    edges,
    ...overrides,
  });
};

/**
 * Create a mindmap canvas
 */
export const createMindmapCanvas = (overrides?: Partial<Canvas>): Canvas => {
  const nodes: CanvasNode[] = [
    createTextNode('Central Topic', {
      id: 'center',
      x: 500,
      y: 300,
      width: 200,
      height: 80,
      color: '1',
    }),
    createTextNode('Branch 1', { id: 'branch-1', x: 200, y: 150, color: '2' }),
    createTextNode('Branch 2', { id: 'branch-2', x: 800, y: 150, color: '3' }),
    createTextNode('Branch 3', { id: 'branch-3', x: 200, y: 450, color: '4' }),
    createTextNode('Branch 4', { id: 'branch-4', x: 800, y: 450, color: '5' }),
    createTextNode('Sub 1.1', { id: 'sub-1-1', x: 50, y: 50, color: '2' }),
    createTextNode('Sub 1.2', { id: 'sub-1-2', x: 50, y: 200, color: '2' }),
    createTextNode('Sub 2.1', { id: 'sub-2-1', x: 950, y: 50, color: '3' }),
    createTextNode('Sub 2.2', { id: 'sub-2-2', x: 950, y: 200, color: '3' }),
  ];

  const edges: CanvasEdge[] = [
    createEdge('center', 'branch-1'),
    createEdge('center', 'branch-2'),
    createEdge('center', 'branch-3'),
    createEdge('center', 'branch-4'),
    createEdge('branch-1', 'sub-1-1'),
    createEdge('branch-1', 'sub-1-2'),
    createEdge('branch-2', 'sub-2-1'),
    createEdge('branch-2', 'sub-2-2'),
  ];

  return createCanvas({
    name: 'Mindmap',
    description: 'A mindmap template with central topic and branches',
    nodes,
    edges,
    ...overrides,
  });
};

/**
 * Canvas factory builder for fluent API
 */
export class CanvasFactory {
  private canvas: Partial<Canvas> = {};
  private nodeList: CanvasNode[] = [];
  private edgeList: CanvasEdge[] = [];

  static create(): CanvasFactory {
    return new CanvasFactory();
  }

  withId(id: string): CanvasFactory {
    this.canvas.id = id;
    return this;
  }

  withName(name: string): CanvasFactory {
    this.canvas.name = name;
    return this;
  }

  withDescription(description: string): CanvasFactory {
    this.canvas.description = description;
    return this;
  }

  withOwner(ownerId: string): CanvasFactory {
    this.canvas.ownerId = ownerId;
    return this;
  }

  inFolder(folderId: string): CanvasFactory {
    this.canvas.folderId = folderId;
    return this;
  }

  withNodes(nodes: CanvasNode[]): CanvasFactory {
    this.nodeList = nodes;
    return this;
  }

  withEdges(edges: CanvasEdge[]): CanvasFactory {
    this.edgeList = edges;
    return this;
  }

  addNode(node: CanvasNode): CanvasFactory {
    this.nodeList.push(node);
    return this;
  }

  addTextNode(text: string, options?: Partial<CanvasNode>): CanvasFactory {
    this.nodeList.push(createTextNode(text, options));
    return this;
  }

  addEdge(fromNode: string, toNode: string, options?: Partial<CanvasEdge>): CanvasFactory {
    this.edgeList.push(createEdge(fromNode, toNode, options));
    return this;
  }

  withViewport(viewport: Partial<CanvasViewport>): CanvasFactory {
    this.canvas.viewport = { ...defaultViewport, ...viewport };
    return this;
  }

  withSettings(settings: Partial<CanvasSettings>): CanvasFactory {
    this.canvas.settings = { ...defaultSettings, ...settings };
    return this;
  }

  asPublic(slug?: string): CanvasFactory {
    this.canvas.isPublic = true;
    this.canvas.publicSlug =
      slug ?? `public-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return this;
  }

  asArchived(): CanvasFactory {
    this.canvas.status = CanvasStatus.ARCHIVED;
    return this;
  }

  withVersion(version: number): CanvasFactory {
    this.canvas.version = version;
    return this;
  }

  build(): Canvas {
    return createCanvas({
      ...this.canvas,
      nodes: this.nodeList,
      edges: this.edgeList,
    });
  }

  buildMany(count: number): Canvas[] {
    return Array.from({ length: count }, (_, i) =>
      createCanvas({
        ...this.canvas,
        name: `${this.canvas.name ?? 'Canvas'} ${i + 1}`,
        nodes: this.nodeList,
        edges: this.edgeList,
      }),
    );
  }
}

export default {
  createNode,
  createTextNode,
  createFileNode,
  createLinkNode,
  createGroupNode,
  createEdge,
  createCanvas,
  createCanvasWithNodes,
  createComplexCanvas,
  createEmptyCanvas,
  createPublicCanvas,
  createArchivedCanvas,
  createCanvases,
  createFlowchartCanvas,
  createMindmapCanvas,
  CanvasFactory,
};
