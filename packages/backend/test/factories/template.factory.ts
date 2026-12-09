/**
 * Template Factory
 *
 * Factory functions for creating CanvasTemplate entities in tests.
 * Includes official templates and community templates.
 */

import { v4 as uuidv4 } from 'uuid';
import { CanvasTemplate, TemplateCanvasData, CanvasNode, CanvasEdge } from '../../src/entities';
import { createTextNode, createGroupNode, createEdge } from './canvas.factory';

/**
 * Default template canvas data
 */
const defaultCanvasData: TemplateCanvasData = {
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  settings: {
    gridEnabled: true,
    gridSize: 20,
    snapToGrid: false,
    showMinimap: true,
    theme: 'auto',
  },
};

/**
 * Create a basic template entity
 */
export const createTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  const template = new CanvasTemplate();

  template.id = overrides?.id ?? uuidv4();
  template.name = overrides?.name ?? `Template ${Date.now()}`;
  template.description = overrides?.description ?? 'Test template description';
  template.category = overrides?.category ?? 'general';
  template.thumbnailUrl = overrides?.thumbnailUrl ?? null;
  template.canvasData = overrides?.canvasData ?? { ...defaultCanvasData };
  template.isPublic = overrides?.isPublic ?? false;
  template.isOfficial = overrides?.isOfficial ?? false;
  template.usageCount = overrides?.usageCount ?? 0;
  template.createdBy = overrides?.createdBy ?? uuidv4();
  template.workspaceId = overrides?.workspaceId ?? null;
  template.tags = overrides?.tags ?? null;
  template.createdAt = overrides?.createdAt ?? new Date();
  template.updatedAt = overrides?.updatedAt ?? new Date();
  template.deletedAt = overrides?.deletedAt ?? null;

  return template;
};

/**
 * Create an official template
 */
export const createOfficialTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  return createTemplate({
    isPublic: true,
    isOfficial: true,
    ...overrides,
  });
};

/**
 * Create a community (public but not official) template
 */
export const createCommunityTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  return createTemplate({
    isPublic: true,
    isOfficial: false,
    ...overrides,
  });
};

/**
 * Create a workspace-specific template
 */
export const createWorkspaceTemplate = (
  workspaceId: string,
  overrides?: Partial<CanvasTemplate>,
): CanvasTemplate => {
  return createTemplate({
    workspaceId,
    isPublic: false,
    isOfficial: false,
    ...overrides,
  });
};

/**
 * Create a flowchart template
 */
export const createFlowchartTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  const nodes: CanvasNode[] = [
    createTextNode('Start', { id: 'start', x: 400, y: 50, color: '3' }),
    createTextNode('Step 1', { id: 'step1', x: 400, y: 150, color: '1' }),
    createTextNode('Decision', { id: 'decision', x: 400, y: 250, color: '4' }),
    createTextNode('Step 2A', { id: 'step2a', x: 250, y: 350, color: '2' }),
    createTextNode('Step 2B', { id: 'step2b', x: 550, y: 350, color: '2' }),
    createTextNode('End', { id: 'end', x: 400, y: 450, color: '6' }),
  ];

  const edges: CanvasEdge[] = [
    createEdge('start', 'step1'),
    createEdge('step1', 'decision'),
    createEdge('decision', 'step2a', { label: 'Yes' }),
    createEdge('decision', 'step2b', { label: 'No' }),
    createEdge('step2a', 'end'),
    createEdge('step2b', 'end'),
  ];

  return createTemplate({
    name: 'Flowchart',
    description: 'A basic flowchart template for process visualization',
    category: 'flowchart',
    tags: ['flowchart', 'process', 'diagram', 'workflow'],
    canvasData: {
      nodes,
      edges,
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: defaultCanvasData.settings,
    },
    isPublic: true,
    isOfficial: true,
    ...overrides,
  });
};

/**
 * Create a mindmap template
 */
export const createMindmapTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  const nodes: CanvasNode[] = [
    createTextNode('Central Idea', {
      id: 'center',
      x: 500,
      y: 300,
      width: 200,
      height: 80,
      color: '1',
    }),
    createTextNode('Topic 1', { id: 'topic1', x: 200, y: 150, color: '2' }),
    createTextNode('Topic 2', { id: 'topic2', x: 800, y: 150, color: '3' }),
    createTextNode('Topic 3', { id: 'topic3', x: 200, y: 450, color: '4' }),
    createTextNode('Topic 4', { id: 'topic4', x: 800, y: 450, color: '5' }),
  ];

  const edges: CanvasEdge[] = [
    createEdge('center', 'topic1', { toEnd: 'none' }),
    createEdge('center', 'topic2', { toEnd: 'none' }),
    createEdge('center', 'topic3', { toEnd: 'none' }),
    createEdge('center', 'topic4', { toEnd: 'none' }),
  ];

  return createTemplate({
    name: 'Mindmap',
    description: 'A mindmap template for brainstorming and idea organization',
    category: 'mindmap',
    tags: ['mindmap', 'brainstorm', 'ideas', 'planning'],
    canvasData: {
      nodes,
      edges,
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: defaultCanvasData.settings,
    },
    isPublic: true,
    isOfficial: true,
    ...overrides,
  });
};

/**
 * Create a wireframe template
 */
export const createWireframeTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  const nodes: CanvasNode[] = [
    createGroupNode('Header', {
      id: 'header',
      x: 50,
      y: 50,
      width: 800,
      height: 80,
      color: '1',
    }),
    createGroupNode('Navigation', {
      id: 'nav',
      x: 50,
      y: 150,
      width: 200,
      height: 500,
      color: '2',
    }),
    createGroupNode('Main Content', {
      id: 'main',
      x: 270,
      y: 150,
      width: 580,
      height: 350,
      color: '3',
    }),
    createGroupNode('Footer', {
      id: 'footer',
      x: 50,
      y: 670,
      width: 800,
      height: 60,
      color: '4',
    }),
    createTextNode('Logo', { id: 'logo', x: 70, y: 70, width: 100, height: 40 }),
    createTextNode('Menu Item 1', {
      id: 'menu1',
      x: 70,
      y: 180,
      width: 160,
      height: 40,
    }),
    createTextNode('Menu Item 2', {
      id: 'menu2',
      x: 70,
      y: 230,
      width: 160,
      height: 40,
    }),
    createTextNode('Menu Item 3', {
      id: 'menu3',
      x: 70,
      y: 280,
      width: 160,
      height: 40,
    }),
    createTextNode('Content Area', {
      id: 'content',
      x: 300,
      y: 200,
      width: 520,
      height: 250,
    }),
  ];

  return createTemplate({
    name: 'Wireframe',
    description: 'A basic wireframe template for UI/UX design',
    category: 'wireframe',
    tags: ['wireframe', 'ui', 'ux', 'design', 'layout'],
    canvasData: {
      nodes,
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: defaultCanvasData.settings,
    },
    isPublic: true,
    isOfficial: true,
    ...overrides,
  });
};

/**
 * Create a Kanban board template
 */
export const createKanbanTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  const nodes: CanvasNode[] = [
    createGroupNode('To Do', {
      id: 'todo',
      x: 50,
      y: 50,
      width: 300,
      height: 500,
      color: '1',
    }),
    createGroupNode('In Progress', {
      id: 'inprogress',
      x: 370,
      y: 50,
      width: 300,
      height: 500,
      color: '2',
    }),
    createGroupNode('Done', {
      id: 'done',
      x: 690,
      y: 50,
      width: 300,
      height: 500,
      color: '3',
    }),
    createTextNode('Task 1', { id: 'task1', x: 70, y: 120, color: '1' }),
    createTextNode('Task 2', { id: 'task2', x: 70, y: 250, color: '1' }),
    createTextNode('Task 3', { id: 'task3', x: 390, y: 120, color: '2' }),
    createTextNode('Task 4', { id: 'task4', x: 710, y: 120, color: '3' }),
  ];

  return createTemplate({
    name: 'Kanban Board',
    description: 'A Kanban board template for task management',
    category: 'planning',
    tags: ['kanban', 'tasks', 'agile', 'project-management'],
    canvasData: {
      nodes,
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: defaultCanvasData.settings,
    },
    isPublic: true,
    isOfficial: true,
    ...overrides,
  });
};

/**
 * Create all official templates
 */
export const createAllOfficialTemplates = (creatorId: string): CanvasTemplate[] => {
  return [
    createFlowchartTemplate({ createdBy: creatorId }),
    createMindmapTemplate({ createdBy: creatorId }),
    createWireframeTemplate({ createdBy: creatorId }),
    createKanbanTemplate({ createdBy: creatorId }),
  ];
};

/**
 * Create multiple templates
 */
export const createTemplates = (
  count: number,
  creatorId?: string,
  overrides?: Partial<CanvasTemplate>,
): CanvasTemplate[] => {
  const categories = ['flowchart', 'mindmap', 'wireframe', 'planning', 'general'];

  return Array.from({ length: count }, (_, index) =>
    createTemplate({
      createdBy: creatorId ?? uuidv4(),
      name: `Template ${index + 1}`,
      category: categories[index % categories.length],
      ...overrides,
    }),
  );
};

/**
 * Create a popular template (high usage count)
 */
export const createPopularTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  return createTemplate({
    isPublic: true,
    usageCount: Math.floor(Math.random() * 10000) + 1000,
    ...overrides,
  });
};

/**
 * Create a deleted template (soft delete)
 */
export const createDeletedTemplate = (overrides?: Partial<CanvasTemplate>): CanvasTemplate => {
  return createTemplate({
    deletedAt: new Date(),
    ...overrides,
  });
};

/**
 * Template factory builder for fluent API
 */
export class TemplateFactory {
  private template: Partial<CanvasTemplate> = {};
  private nodeList: CanvasNode[] = [];
  private edgeList: CanvasEdge[] = [];

  static create(): TemplateFactory {
    return new TemplateFactory();
  }

  withId(id: string): TemplateFactory {
    this.template.id = id;
    return this;
  }

  withName(name: string): TemplateFactory {
    this.template.name = name;
    return this;
  }

  withDescription(description: string): TemplateFactory {
    this.template.description = description;
    return this;
  }

  inCategory(category: string): TemplateFactory {
    this.template.category = category;
    return this;
  }

  createdBy(userId: string): TemplateFactory {
    this.template.createdBy = userId;
    return this;
  }

  inWorkspace(workspaceId: string): TemplateFactory {
    this.template.workspaceId = workspaceId;
    return this;
  }

  withTags(tags: string[]): TemplateFactory {
    this.template.tags = tags;
    return this;
  }

  withNodes(nodes: CanvasNode[]): TemplateFactory {
    this.nodeList = nodes;
    return this;
  }

  withEdges(edges: CanvasEdge[]): TemplateFactory {
    this.edgeList = edges;
    return this;
  }

  addNode(node: CanvasNode): TemplateFactory {
    this.nodeList.push(node);
    return this;
  }

  addEdge(fromNode: string, toNode: string): TemplateFactory {
    this.edgeList.push(createEdge(fromNode, toNode));
    return this;
  }

  asPublic(): TemplateFactory {
    this.template.isPublic = true;
    return this;
  }

  asPrivate(): TemplateFactory {
    this.template.isPublic = false;
    return this;
  }

  asOfficial(): TemplateFactory {
    this.template.isPublic = true;
    this.template.isOfficial = true;
    return this;
  }

  withUsageCount(count: number): TemplateFactory {
    this.template.usageCount = count;
    return this;
  }

  withThumbnail(url: string): TemplateFactory {
    this.template.thumbnailUrl = url;
    return this;
  }

  deleted(): TemplateFactory {
    this.template.deletedAt = new Date();
    return this;
  }

  build(): CanvasTemplate {
    if (this.nodeList.length > 0 || this.edgeList.length > 0) {
      this.template.canvasData = {
        nodes: this.nodeList,
        edges: this.edgeList,
        viewport: { x: 0, y: 0, zoom: 1 },
        settings: defaultCanvasData.settings,
      };
    }
    return createTemplate(this.template);
  }

  buildMany(count: number): CanvasTemplate[] {
    return Array.from({ length: count }, (_, i) =>
      createTemplate({
        ...this.template,
        name: `${this.template.name ?? 'Template'} ${i + 1}`,
      }),
    );
  }
}

export default {
  createTemplate,
  createOfficialTemplate,
  createCommunityTemplate,
  createWorkspaceTemplate,
  createFlowchartTemplate,
  createMindmapTemplate,
  createWireframeTemplate,
  createKanbanTemplate,
  createAllOfficialTemplates,
  createTemplates,
  createPopularTemplate,
  createDeletedTemplate,
  TemplateFactory,
};
