import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import * as jwt from 'jsonwebtoken';

import {
  Canvas,
  CanvasStatus,
  CanvasNode,
  CanvasEdge,
  CanvasViewport,
  CanvasSettings,
} from '../../src/entities/canvas.entity';
import { User, AuthProvider } from '../../src/entities/user.entity';

/**
 * Canvas Test Helpers
 *
 * Utility functions for creating and managing test data in canvas tests.
 */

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
 * Create a test canvas
 */
export async function createTestCanvas(
  repository: Repository<Canvas>,
  options: Partial<Canvas> = {},
): Promise<Canvas> {
  const canvas = repository.create({
    id: options.id ?? uuidv4(),
    name: options.name ?? 'Test Canvas',
    description: options.description ?? 'Test canvas description',
    ownerId: options.ownerId ?? uuidv4(),
    folderId: options.folderId ?? null,
    nodes: options.nodes ?? [],
    edges: options.edges ?? [],
    viewport: options.viewport ?? defaultViewport,
    settings: options.settings ?? defaultSettings,
    status: options.status ?? CanvasStatus.ACTIVE,
    isPublic: options.isPublic ?? false,
    publicSlug: options.publicSlug ?? null,
    thumbnailUrl: options.thumbnailUrl ?? null,
    version: options.version ?? 1,
  });

  return repository.save(canvas);
}

/**
 * Create a test node
 */
export function createTestNode(options: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id: options.id ?? `node-${uuidv4().slice(0, 8)}`,
    type: options.type ?? 'text',
    x: options.x ?? Math.floor(Math.random() * 1000),
    y: options.y ?? Math.floor(Math.random() * 1000),
    width: options.width ?? 250,
    height: options.height ?? 120,
    text: options.text,
    color: options.color,
    file: options.file,
    url: options.url,
    label: options.label,
    subpath: options.subpath,
    background: options.background,
    backgroundStyle: options.backgroundStyle,
  };
}

/**
 * Create a text node
 */
export function createTextNode(text: string, options: Partial<CanvasNode> = {}): CanvasNode {
  return createTestNode({
    ...options,
    type: 'text',
    text,
  });
}

/**
 * Create a file node
 */
export function createFileNode(file: string, options: Partial<CanvasNode> = {}): CanvasNode {
  return createTestNode({
    ...options,
    type: 'file',
    file,
  });
}

/**
 * Create a link node
 */
export function createLinkNode(url: string, options: Partial<CanvasNode> = {}): CanvasNode {
  return createTestNode({
    ...options,
    type: 'link',
    url,
  });
}

/**
 * Create a group node
 */
export function createGroupNode(label: string, options: Partial<CanvasNode> = {}): CanvasNode {
  return createTestNode({
    ...options,
    type: 'group',
    label,
    width: options.width ?? 400,
    height: options.height ?? 300,
  });
}

/**
 * Create a test edge
 */
export function createTestEdge(
  fromNode: string,
  toNode: string,
  options: Partial<CanvasEdge> = {},
): CanvasEdge {
  return {
    id: options.id ?? `edge-${uuidv4().slice(0, 8)}`,
    fromNode,
    toNode,
    fromSide: options.fromSide,
    toSide: options.toSide,
    fromEnd: options.fromEnd,
    toEnd: options.toEnd ?? 'arrow',
    color: options.color,
    label: options.label,
  };
}

/**
 * Create a test user
 */
export async function createTestUser(
  repository: Repository<User>,
  options: Partial<User> = {},
): Promise<User> {
  const user = repository.create({
    id: options.id ?? uuidv4(),
    email: options.email ?? `test-${Date.now()}@example.com`,
    name: options.name ?? 'Test User',
    avatar: options.avatar ?? null,
    provider: options.provider ?? AuthProvider.LOCAL,
    providerId: options.providerId ?? null,
    passwordHash: options.passwordHash ?? '$2b$12$testpasswordhash',
    emailVerified: options.emailVerified ?? true,
    credits: options.credits ?? 100,
    preferences: options.preferences ?? {},
    lastLoginAt: options.lastLoginAt ?? new Date(),
  });

  return repository.save(user);
}

/**
 * Generate an auth token for testing
 */
export async function generateAuthToken(
  user: User,
  secret: string = 'test-jwt-secret',
  expiresIn: string = '1h',
): Promise<string> {
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
  };

  return jwt.sign(payload, secret, { expiresIn });
}

/**
 * Generate an expired auth token
 */
export async function generateExpiredAuthToken(
  user: User,
  secret: string = 'test-jwt-secret',
): Promise<string> {
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
  };

  return jwt.sign(payload, secret, { expiresIn: '-1h' });
}

/**
 * Create a canvas with sample content
 */
export async function createCanvasWithContent(
  repository: Repository<Canvas>,
  ownerId: string,
  options: {
    nodeCount?: number;
    edgeCount?: number;
    name?: string;
  } = {},
): Promise<Canvas> {
  const { nodeCount = 5, edgeCount = 4, name = 'Canvas With Content' } = options;

  const nodes: CanvasNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    nodes.push(
      createTextNode(`Node ${i + 1}`, {
        id: `node-${i + 1}`,
        x: (i % 3) * 300,
        y: Math.floor(i / 3) * 200,
      }),
    );
  }

  const edges: CanvasEdge[] = [];
  for (let i = 0; i < Math.min(edgeCount, nodeCount - 1); i++) {
    edges.push(createTestEdge(`node-${i + 1}`, `node-${i + 2}`));
  }

  return createTestCanvas(repository, {
    name,
    ownerId,
    nodes,
    edges,
  });
}

/**
 * Create multiple test canvases
 */
export async function createTestCanvases(
  repository: Repository<Canvas>,
  ownerId: string,
  count: number,
): Promise<Canvas[]> {
  const canvases: Canvas[] = [];

  for (let i = 0; i < count; i++) {
    const canvas = await createTestCanvas(repository, {
      name: `Test Canvas ${i + 1}`,
      ownerId,
    });
    canvases.push(canvas);
  }

  return canvases;
}

/**
 * Create a public canvas
 */
export async function createPublicCanvas(
  repository: Repository<Canvas>,
  ownerId: string,
  options: Partial<Canvas> = {},
): Promise<Canvas> {
  const publicSlug = `public-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return createTestCanvas(repository, {
    ...options,
    ownerId,
    isPublic: true,
    publicSlug,
  });
}

/**
 * Clean up test data
 */
export async function cleanupTestData(
  canvasRepository: Repository<Canvas>,
  userRepository: Repository<User>,
): Promise<void> {
  await canvasRepository.delete({});
  await userRepository.delete({});
}

/**
 * Clean up test canvases by owner
 */
export async function cleanupUserCanvases(
  repository: Repository<Canvas>,
  ownerId: string,
): Promise<void> {
  await repository.delete({ ownerId });
}

/**
 * Validate canvas against JSON Canvas spec
 */
export function validateCanvasFormat(canvas: Canvas): boolean {
  // Check required fields
  if (!canvas.nodes || !Array.isArray(canvas.nodes)) {
    return false;
  }

  if (!canvas.edges || !Array.isArray(canvas.edges)) {
    return false;
  }

  // Validate nodes
  for (const node of canvas.nodes) {
    if (!validateNode(node)) {
      return false;
    }
  }

  // Validate edges
  for (const edge of canvas.edges) {
    if (!validateEdge(edge)) {
      return false;
    }
  }

  return true;
}

/**
 * Validate node against JSON Canvas spec
 */
export function validateNode(node: CanvasNode): boolean {
  const validTypes = ['text', 'file', 'link', 'group'];

  if (!node.id || typeof node.id !== 'string') {
    return false;
  }

  if (!node.type || !validTypes.includes(node.type)) {
    return false;
  }

  if (typeof node.x !== 'number' || typeof node.y !== 'number') {
    return false;
  }

  if (typeof node.width !== 'number' || typeof node.height !== 'number') {
    return false;
  }

  // Validate color if present
  if (node.color) {
    const validColors = ['1', '2', '3', '4', '5', '6'];
    if (!validColors.includes(node.color) && !isValidHexColor(node.color)) {
      return false;
    }
  }

  return true;
}

/**
 * Validate edge against JSON Canvas spec
 */
export function validateEdge(edge: CanvasEdge): boolean {
  const validSides = ['top', 'right', 'bottom', 'left'];
  const validEnds = ['none', 'arrow'];

  if (!edge.id || typeof edge.id !== 'string') {
    return false;
  }

  if (!edge.fromNode || typeof edge.fromNode !== 'string') {
    return false;
  }

  if (!edge.toNode || typeof edge.toNode !== 'string') {
    return false;
  }

  if (edge.fromSide && !validSides.includes(edge.fromSide)) {
    return false;
  }

  if (edge.toSide && !validSides.includes(edge.toSide)) {
    return false;
  }

  if (edge.fromEnd && !validEnds.includes(edge.fromEnd)) {
    return false;
  }

  if (edge.toEnd && !validEnds.includes(edge.toEnd)) {
    return false;
  }

  return true;
}

/**
 * Check if a string is a valid hex color
 */
function isValidHexColor(color: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(color);
}

/**
 * Generate mock canvas data for testing
 */
export function generateMockCanvasData(
  options: {
    nodeCount?: number;
    edgeCount?: number;
  } = {},
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const { nodeCount = 5, edgeCount = 4 } = options;

  const nodes: CanvasNode[] = [];
  const nodeIds: string[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const nodeId = `node-${i + 1}`;
    nodeIds.push(nodeId);
    nodes.push(
      createTextNode(`Content for node ${i + 1}`, {
        id: nodeId,
        x: (i % 4) * 300,
        y: Math.floor(i / 4) * 200,
        color: String((i % 6) + 1) as '1' | '2' | '3' | '4' | '5' | '6',
      }),
    );
  }

  const edges: CanvasEdge[] = [];
  for (let i = 0; i < Math.min(edgeCount, nodeCount - 1); i++) {
    edges.push(
      createTestEdge(nodeIds[i], nodeIds[i + 1], {
        toEnd: i % 2 === 0 ? 'arrow' : 'none',
      }),
    );
  }

  return { nodes, edges };
}

/**
 * Wait for a condition to be true
 */
export async function waitFor(
  condition: () => Promise<boolean>,
  timeout: number = 5000,
  interval: number = 100,
): Promise<void> {
  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    if (await condition()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, interval));
  }

  throw new Error(`Timeout waiting for condition after ${timeout}ms`);
}

/**
 * Assert canvas content matches expected
 */
export function assertCanvasContent(
  canvas: Canvas,
  expected: { nodes?: CanvasNode[]; edges?: CanvasEdge[] },
): void {
  if (expected.nodes) {
    expect(canvas.nodes).toHaveLength(expected.nodes.length);
    expected.nodes.forEach((node, index) => {
      expect(canvas.nodes[index].id).toBe(node.id);
      expect(canvas.nodes[index].type).toBe(node.type);
    });
  }

  if (expected.edges) {
    expect(canvas.edges).toHaveLength(expected.edges.length);
    expected.edges.forEach((edge, index) => {
      expect(canvas.edges[index].fromNode).toBe(edge.fromNode);
      expect(canvas.edges[index].toNode).toBe(edge.toNode);
    });
  }
}
