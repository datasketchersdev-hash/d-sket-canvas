/**
 * Template Seed
 *
 * Creates official and community canvas templates.
 */

import { EntityManager } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { BaseSeed, SeedLogger, SeedOptions } from './base-seed';
import { CanvasTemplate, TemplateCanvasData, CanvasNode, CanvasEdge } from '../../entities';
import { getAdminUser } from './user.seed';

/**
 * Template Seed Class
 */
export class TemplateSeed extends BaseSeed {
  readonly name = 'TemplateSeed';
  readonly dependencies = ['UserSeed'];

  private createdTemplateIds: string[] = [];

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    super(logger, options);
  }

  /**
   * Check if templates already exist
   */
  async shouldSkip(manager: EntityManager): Promise<boolean> {
    const count = await manager.count(CanvasTemplate, {
      where: { isOfficial: true },
    });
    return count > 0;
  }

  /**
   * Run the template seed
   */
  async run(manager: EntityManager): Promise<number> {
    let recordCount = 0;

    const admin = await getAdminUser(manager);
    if (!admin) {
      throw new NotFoundException('Admin user not found. Run UserSeed first.');
    }

    // Create official templates
    const officialTemplates = await this.createOfficialTemplates(manager, admin.id);
    recordCount += officialTemplates.length;

    // Create community templates
    const communityTemplates = await this.createCommunityTemplates(manager, admin.id);
    recordCount += communityTemplates.length;

    return recordCount;
  }

  /**
   * Create official templates
   */
  private async createOfficialTemplates(
    manager: EntityManager,
    creatorId: string,
  ): Promise<CanvasTemplate[]> {
    this.verbose('Creating official templates');

    const templates: CanvasTemplate[] = [];

    // Basic Flowchart
    templates.push(
      await this.createTemplate(manager, {
        name: 'Basic Flowchart',
        description: 'A simple flowchart template for process visualization',
        category: 'flowchart',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['flowchart', 'process', 'diagram', 'official'],
        canvasData: this.createFlowchartData(),
      }),
    );

    // Mindmap
    templates.push(
      await this.createTemplate(manager, {
        name: 'Mindmap',
        description: 'A mindmap template for brainstorming and idea organization',
        category: 'mindmap',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['mindmap', 'brainstorm', 'ideas', 'official'],
        canvasData: this.createMindmapData(),
      }),
    );

    // Wireframe
    templates.push(
      await this.createTemplate(manager, {
        name: 'Web Wireframe',
        description: 'A wireframe template for web page layout design',
        category: 'wireframe',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['wireframe', 'ui', 'ux', 'web', 'official'],
        canvasData: this.createWireframeData(),
      }),
    );

    // Kanban Board
    templates.push(
      await this.createTemplate(manager, {
        name: 'Kanban Board',
        description: 'A Kanban board template for task management',
        category: 'planning',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['kanban', 'tasks', 'agile', 'project', 'official'],
        canvasData: this.createKanbanData(),
      }),
    );

    // SWOT Analysis
    templates.push(
      await this.createTemplate(manager, {
        name: 'SWOT Analysis',
        description: 'A SWOT analysis template for strategic planning',
        category: 'planning',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['swot', 'analysis', 'strategy', 'business', 'official'],
        canvasData: this.createSwotData(),
      }),
    );

    // User Journey Map
    templates.push(
      await this.createTemplate(manager, {
        name: 'User Journey Map',
        description: 'A template for mapping user experience journeys',
        category: 'ux',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        tags: ['ux', 'user-journey', 'experience', 'customer', 'official'],
        canvasData: this.createUserJourneyData(),
      }),
    );

    // ──────────────────────────────────────────────────────────────────────────
    // Phase 3-B: 한국어 공식 템플릿 6종
    // ──────────────────────────────────────────────────────────────────────────

    // 1. 회의록
    templates.push(
      await this.createTemplate(manager, {
        name: '회의록',
        description: '팀 회의 내용을 체계적으로 기록하는 템플릿',
        category: 'meeting',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: false,
        tags: ['회의록', 'meeting', '기록', 'official'],
        canvasData: this.createMeetingMinutesData(),
      }),
    );

    // 2. OKR
    templates.push(
      await this.createTemplate(manager, {
        name: 'OKR',
        description: '목표(Objective)와 핵심 결과(Key Results)를 시각화하는 OKR 프레임워크 템플릿',
        category: 'planning',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: false,
        tags: ['okr', '목표', '성과', 'kpi', 'official'],
        canvasData: this.createOkrData(),
      }),
    );

    // 3. 브레인스토밍
    templates.push(
      await this.createTemplate(manager, {
        name: '브레인스토밍',
        description: '자유로운 아이디어 발산을 위한 브레인스토밍 보드 템플릿',
        category: 'brainstorm',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: false,
        tags: ['브레인스토밍', 'brainstorm', '아이디어', 'ideation', 'official'],
        canvasData: this.createBrainstormData(),
      }),
    );

    // 4. 프로젝트 로드맵
    templates.push(
      await this.createTemplate(manager, {
        name: '프로젝트 로드맵',
        description: '프로젝트 일정과 마일스톤을 한눈에 볼 수 있는 로드맵 템플릿',
        category: 'roadmap',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: true,
        tags: ['로드맵', 'roadmap', '프로젝트', '마일스톤', 'official'],
        canvasData: this.createProjectRoadmapData(),
      }),
    );

    // 5. 유저저니맵
    templates.push(
      await this.createTemplate(manager, {
        name: '유저저니맵',
        description: '사용자 경험 여정을 단계별로 시각화하는 유저저니맵 템플릿',
        category: 'ux',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: true,
        tags: ['유저저니맵', 'user-journey', 'ux', '사용자경험', 'official'],
        canvasData: this.createKoreanUserJourneyData(),
      }),
    );

    // 6. 제품 로드맵
    templates.push(
      await this.createTemplate(manager, {
        name: '제품 로드맵',
        description: '제품 기능 계획과 출시 일정을 관리하는 제품 로드맵 템플릿',
        category: 'roadmap',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: true,
        isPremium: true,
        tags: ['제품로드맵', 'product-roadmap', '기능', '출시', 'official'],
        canvasData: this.createProductRoadmapData(),
      }),
    );

    return templates;
  }

  /**
   * Create community templates
   */
  private async createCommunityTemplates(
    manager: EntityManager,
    creatorId: string,
  ): Promise<CanvasTemplate[]> {
    this.verbose('Creating community templates');

    const templates: CanvasTemplate[] = [];

    // Decision Tree
    templates.push(
      await this.createTemplate(manager, {
        name: 'Decision Tree',
        description: 'A decision tree template for visualizing choices',
        category: 'flowchart',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: false,
        usageCount: Math.floor(Math.random() * 1000) + 100,
        tags: ['decision', 'tree', 'choices', 'logic'],
        canvasData: this.createDecisionTreeData(),
      }),
    );

    // Project Timeline
    templates.push(
      await this.createTemplate(manager, {
        name: 'Project Timeline',
        description: 'A timeline template for project milestones',
        category: 'planning',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: false,
        usageCount: Math.floor(Math.random() * 500) + 50,
        tags: ['timeline', 'project', 'milestones', 'planning'],
        canvasData: this.createTimelineData(),
      }),
    );

    // Org Chart
    templates.push(
      await this.createTemplate(manager, {
        name: 'Organization Chart',
        description: 'An organization chart template for team structure',
        category: 'diagram',
        createdBy: creatorId,
        isPublic: true,
        isOfficial: false,
        usageCount: Math.floor(Math.random() * 800) + 200,
        tags: ['org-chart', 'organization', 'team', 'hierarchy'],
        canvasData: this.createOrgChartData(),
      }),
    );

    return templates;
  }

  /**
   * Helper to create and save a template
   */
  private async createTemplate(
    manager: EntityManager,
    data: Partial<CanvasTemplate>,
  ): Promise<CanvasTemplate> {
    const template = manager.create(CanvasTemplate, data);
    const saved = await manager.save(template);
    this.createdTemplateIds.push(saved.id);
    return saved;
  }

  /**
   * Create flowchart template data
   */
  private createFlowchartData(): TemplateCanvasData {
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
        id: 'step1',
        type: 'text',
        x: 400,
        y: 150,
        width: 200,
        height: 80,
        text: 'Step 1',
        color: '1',
      },
      {
        id: 'decision',
        type: 'text',
        x: 400,
        y: 270,
        width: 200,
        height: 80,
        text: 'Decision',
        color: '4',
      },
      {
        id: 'step2a',
        type: 'text',
        x: 200,
        y: 390,
        width: 180,
        height: 70,
        text: 'Step 2A',
        color: '2',
      },
      {
        id: 'step2b',
        type: 'text',
        x: 600,
        y: 390,
        width: 180,
        height: 70,
        text: 'Step 2B',
        color: '2',
      },
      { id: 'end', type: 'text', x: 400, y: 500, width: 150, height: 60, text: 'End', color: '6' },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'start', toNode: 'step1', toEnd: 'arrow' },
      { id: 'e2', fromNode: 'step1', toNode: 'decision', toEnd: 'arrow' },
      {
        id: 'e3',
        fromNode: 'decision',
        toNode: 'step2a',
        toEnd: 'arrow',
        label: 'Yes',
        fromSide: 'left',
      },
      {
        id: 'e4',
        fromNode: 'decision',
        toNode: 'step2b',
        toEnd: 'arrow',
        label: 'No',
        fromSide: 'right',
      },
      { id: 'e5', fromNode: 'step2a', toNode: 'end', toEnd: 'arrow' },
      { id: 'e6', fromNode: 'step2b', toNode: 'end', toEnd: 'arrow' },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create mindmap template data
   */
  private createMindmapData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'center',
        type: 'text',
        x: 500,
        y: 300,
        width: 200,
        height: 100,
        text: 'Central Idea',
        color: '1',
      },
      {
        id: 'branch1',
        type: 'text',
        x: 200,
        y: 150,
        width: 150,
        height: 70,
        text: 'Branch 1',
        color: '2',
      },
      {
        id: 'branch2',
        type: 'text',
        x: 800,
        y: 150,
        width: 150,
        height: 70,
        text: 'Branch 2',
        color: '3',
      },
      {
        id: 'branch3',
        type: 'text',
        x: 200,
        y: 450,
        width: 150,
        height: 70,
        text: 'Branch 3',
        color: '4',
      },
      {
        id: 'branch4',
        type: 'text',
        x: 800,
        y: 450,
        width: 150,
        height: 70,
        text: 'Branch 4',
        color: '5',
      },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'center', toNode: 'branch1', toEnd: 'none' },
      { id: 'e2', fromNode: 'center', toNode: 'branch2', toEnd: 'none' },
      { id: 'e3', fromNode: 'center', toNode: 'branch3', toEnd: 'none' },
      { id: 'e4', fromNode: 'center', toNode: 'branch4', toEnd: 'none' },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create wireframe template data
   */
  private createWireframeData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'header',
        type: 'group',
        x: 50,
        y: 50,
        width: 800,
        height: 80,
        label: 'Header',
        color: '1',
      },
      {
        id: 'nav',
        type: 'group',
        x: 50,
        y: 150,
        width: 200,
        height: 400,
        label: 'Navigation',
        color: '2',
      },
      {
        id: 'main',
        type: 'group',
        x: 270,
        y: 150,
        width: 580,
        height: 280,
        label: 'Main Content',
        color: '3',
      },
      {
        id: 'sidebar',
        type: 'group',
        x: 270,
        y: 450,
        width: 580,
        height: 100,
        label: 'Sidebar',
        color: '4',
      },
      {
        id: 'footer',
        type: 'group',
        x: 50,
        y: 570,
        width: 800,
        height: 60,
        label: 'Footer',
        color: '5',
      },
    ];

    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create Kanban board template data
   */
  private createKanbanData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'todo',
        type: 'group',
        x: 50,
        y: 50,
        width: 280,
        height: 500,
        label: 'To Do',
        color: '1',
      },
      {
        id: 'progress',
        type: 'group',
        x: 350,
        y: 50,
        width: 280,
        height: 500,
        label: 'In Progress',
        color: '2',
      },
      {
        id: 'review',
        type: 'group',
        x: 650,
        y: 50,
        width: 280,
        height: 500,
        label: 'Review',
        color: '4',
      },
      {
        id: 'done',
        type: 'group',
        x: 950,
        y: 50,
        width: 280,
        height: 500,
        label: 'Done',
        color: '3',
      },
      {
        id: 'task1',
        type: 'text',
        x: 70,
        y: 120,
        width: 240,
        height: 80,
        text: 'Task 1',
        color: '1',
      },
      {
        id: 'task2',
        type: 'text',
        x: 70,
        y: 220,
        width: 240,
        height: 80,
        text: 'Task 2',
        color: '1',
      },
      {
        id: 'task3',
        type: 'text',
        x: 370,
        y: 120,
        width: 240,
        height: 80,
        text: 'Task 3',
        color: '2',
      },
    ];

    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create SWOT analysis template data
   */
  private createSwotData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'strengths',
        type: 'group',
        x: 50,
        y: 50,
        width: 400,
        height: 300,
        label: 'Strengths',
        color: '3',
      },
      {
        id: 'weaknesses',
        type: 'group',
        x: 470,
        y: 50,
        width: 400,
        height: 300,
        label: 'Weaknesses',
        color: '6',
      },
      {
        id: 'opportunities',
        type: 'group',
        x: 50,
        y: 370,
        width: 400,
        height: 300,
        label: 'Opportunities',
        color: '2',
      },
      {
        id: 'threats',
        type: 'group',
        x: 470,
        y: 370,
        width: 400,
        height: 300,
        label: 'Threats',
        color: '4',
      },
    ];

    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create User Journey template data
   */
  private createUserJourneyData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'awareness',
        type: 'group',
        x: 50,
        y: 100,
        width: 200,
        height: 400,
        label: 'Awareness',
        color: '1',
      },
      {
        id: 'consideration',
        type: 'group',
        x: 270,
        y: 100,
        width: 200,
        height: 400,
        label: 'Consideration',
        color: '2',
      },
      {
        id: 'decision',
        type: 'group',
        x: 490,
        y: 100,
        width: 200,
        height: 400,
        label: 'Decision',
        color: '3',
      },
      {
        id: 'purchase',
        type: 'group',
        x: 710,
        y: 100,
        width: 200,
        height: 400,
        label: 'Purchase',
        color: '4',
      },
      {
        id: 'retention',
        type: 'group',
        x: 930,
        y: 100,
        width: 200,
        height: 400,
        label: 'Retention',
        color: '5',
      },
    ];

    const edges: CanvasEdge[] = [
      {
        id: 'e1',
        fromNode: 'awareness',
        toNode: 'consideration',
        toEnd: 'arrow',
        fromSide: 'right',
        toSide: 'left',
      },
      {
        id: 'e2',
        fromNode: 'consideration',
        toNode: 'decision',
        toEnd: 'arrow',
        fromSide: 'right',
        toSide: 'left',
      },
      {
        id: 'e3',
        fromNode: 'decision',
        toNode: 'purchase',
        toEnd: 'arrow',
        fromSide: 'right',
        toSide: 'left',
      },
      {
        id: 'e4',
        fromNode: 'purchase',
        toNode: 'retention',
        toEnd: 'arrow',
        fromSide: 'right',
        toSide: 'left',
      },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create Decision Tree template data
   */
  private createDecisionTreeData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'q1',
        type: 'text',
        x: 400,
        y: 50,
        width: 200,
        height: 80,
        text: 'Question 1?',
        color: '4',
      },
      {
        id: 'q2a',
        type: 'text',
        x: 200,
        y: 180,
        width: 180,
        height: 70,
        text: 'Question 2A?',
        color: '4',
      },
      {
        id: 'q2b',
        type: 'text',
        x: 600,
        y: 180,
        width: 180,
        height: 70,
        text: 'Question 2B?',
        color: '4',
      },
      {
        id: 'r1',
        type: 'text',
        x: 100,
        y: 300,
        width: 150,
        height: 60,
        text: 'Result 1',
        color: '3',
      },
      {
        id: 'r2',
        type: 'text',
        x: 300,
        y: 300,
        width: 150,
        height: 60,
        text: 'Result 2',
        color: '3',
      },
      {
        id: 'r3',
        type: 'text',
        x: 500,
        y: 300,
        width: 150,
        height: 60,
        text: 'Result 3',
        color: '3',
      },
      {
        id: 'r4',
        type: 'text',
        x: 700,
        y: 300,
        width: 150,
        height: 60,
        text: 'Result 4',
        color: '3',
      },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'q1', toNode: 'q2a', toEnd: 'arrow', label: 'Yes' },
      { id: 'e2', fromNode: 'q1', toNode: 'q2b', toEnd: 'arrow', label: 'No' },
      { id: 'e3', fromNode: 'q2a', toNode: 'r1', toEnd: 'arrow', label: 'Yes' },
      { id: 'e4', fromNode: 'q2a', toNode: 'r2', toEnd: 'arrow', label: 'No' },
      { id: 'e5', fromNode: 'q2b', toNode: 'r3', toEnd: 'arrow', label: 'Yes' },
      { id: 'e6', fromNode: 'q2b', toNode: 'r4', toEnd: 'arrow', label: 'No' },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create Timeline template data
   */
  private createTimelineData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'm1',
        type: 'text',
        x: 100,
        y: 200,
        width: 180,
        height: 80,
        text: 'Milestone 1\nJan',
        color: '1',
      },
      {
        id: 'm2',
        type: 'text',
        x: 320,
        y: 200,
        width: 180,
        height: 80,
        text: 'Milestone 2\nFeb',
        color: '2',
      },
      {
        id: 'm3',
        type: 'text',
        x: 540,
        y: 200,
        width: 180,
        height: 80,
        text: 'Milestone 3\nMar',
        color: '3',
      },
      {
        id: 'm4',
        type: 'text',
        x: 760,
        y: 200,
        width: 180,
        height: 80,
        text: 'Milestone 4\nApr',
        color: '4',
      },
      {
        id: 'm5',
        type: 'text',
        x: 980,
        y: 200,
        width: 180,
        height: 80,
        text: 'Launch\nMay',
        color: '5',
      },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'm1', toNode: 'm2', toEnd: 'arrow', fromSide: 'right', toSide: 'left' },
      { id: 'e2', fromNode: 'm2', toNode: 'm3', toEnd: 'arrow', fromSide: 'right', toSide: 'left' },
      { id: 'e3', fromNode: 'm3', toNode: 'm4', toEnd: 'arrow', fromSide: 'right', toSide: 'left' },
      { id: 'e4', fromNode: 'm4', toNode: 'm5', toEnd: 'arrow', fromSide: 'right', toSide: 'left' },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Create Org Chart template data
   */
  private createOrgChartData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      { id: 'ceo', type: 'text', x: 400, y: 50, width: 200, height: 70, text: 'CEO', color: '1' },
      { id: 'cto', type: 'text', x: 200, y: 170, width: 180, height: 60, text: 'CTO', color: '2' },
      { id: 'cfo', type: 'text', x: 420, y: 170, width: 180, height: 60, text: 'CFO', color: '3' },
      { id: 'cmo', type: 'text', x: 640, y: 170, width: 180, height: 60, text: 'CMO', color: '4' },
      {
        id: 'dev1',
        type: 'text',
        x: 100,
        y: 280,
        width: 150,
        height: 50,
        text: 'Dev Lead',
        color: '2',
      },
      {
        id: 'dev2',
        type: 'text',
        x: 280,
        y: 280,
        width: 150,
        height: 50,
        text: 'QA Lead',
        color: '2',
      },
      {
        id: 'fin1',
        type: 'text',
        x: 460,
        y: 280,
        width: 150,
        height: 50,
        text: 'Accounting',
        color: '3',
      },
      {
        id: 'mkt1',
        type: 'text',
        x: 640,
        y: 280,
        width: 150,
        height: 50,
        text: 'Marketing',
        color: '4',
      },
    ];

    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'ceo', toNode: 'cto', toEnd: 'none' },
      { id: 'e2', fromNode: 'ceo', toNode: 'cfo', toEnd: 'none' },
      { id: 'e3', fromNode: 'ceo', toNode: 'cmo', toEnd: 'none' },
      { id: 'e4', fromNode: 'cto', toNode: 'dev1', toEnd: 'none' },
      { id: 'e5', fromNode: 'cto', toNode: 'dev2', toEnd: 'none' },
      { id: 'e6', fromNode: 'cfo', toNode: 'fin1', toEnd: 'none' },
      { id: 'e7', fromNode: 'cmo', toNode: 'mkt1', toEnd: 'none' },
    ];

    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } };
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Phase 3-B: 한국어 공식 템플릿 데이터 생성 메서드 6종
  // ──────────────────────────────────────────────────────────────────────────

  /** 회의록 템플릿 */
  private createMeetingMinutesData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'title',
        type: 'text',
        x: 300,
        y: 20,
        width: 400,
        height: 60,
        text: '📋 회의록',
        color: '1',
      },
      {
        id: 'info',
        type: 'text',
        x: 100,
        y: 100,
        width: 600,
        height: 80,
        text: '📅 날짜:                🕐 시간:                📍 장소:\n👥 참석자:',
      },
      {
        id: 'agenda',
        type: 'text',
        x: 100,
        y: 200,
        width: 600,
        height: 120,
        text: '📌 안건\n1. \n2. \n3. ',
      },
      {
        id: 'discussion',
        type: 'text',
        x: 100,
        y: 340,
        width: 600,
        height: 160,
        text: '💬 논의 내용\n\n\n',
      },
      {
        id: 'decision',
        type: 'text',
        x: 100,
        y: 520,
        width: 600,
        height: 120,
        text: '✅ 결정사항\n1. \n2. ',
        color: '4',
      },
      {
        id: 'action',
        type: 'text',
        x: 100,
        y: 660,
        width: 600,
        height: 120,
        text: '🎯 Action Items\n담당자 | 내용 | 기한\n- | - | -',
        color: '6',
      },
    ];
    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /** OKR 템플릿 */
  private createOkrData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'title',
        type: 'text',
        x: 250,
        y: 20,
        width: 500,
        height: 60,
        text: '🎯 OKR — 목표와 핵심 결과',
        color: '1',
      },
      {
        id: 'period',
        type: 'text',
        x: 250,
        y: 90,
        width: 500,
        height: 40,
        text: '📅 기간: 2024 Q1  |  팀:',
      },
      {
        id: 'o1',
        type: 'text',
        x: 100,
        y: 160,
        width: 800,
        height: 60,
        text: '🏆 Objective 1: 여기에 목표를 작성하세요',
        color: '2',
      },
      {
        id: 'kr11',
        type: 'text',
        x: 140,
        y: 240,
        width: 360,
        height: 100,
        text: '📊 KR 1.1\n목표: \n0% → 100%',
      },
      {
        id: 'kr12',
        type: 'text',
        x: 520,
        y: 240,
        width: 360,
        height: 100,
        text: '📊 KR 1.2\n목표: \n0% → 100%',
      },
      {
        id: 'o2',
        type: 'text',
        x: 100,
        y: 380,
        width: 800,
        height: 60,
        text: '🏆 Objective 2: 여기에 목표를 작성하세요',
        color: '3',
      },
      {
        id: 'kr21',
        type: 'text',
        x: 140,
        y: 460,
        width: 360,
        height: 100,
        text: '📊 KR 2.1\n목표: \n0% → 100%',
      },
      {
        id: 'kr22',
        type: 'text',
        x: 520,
        y: 460,
        width: 360,
        height: 100,
        text: '📊 KR 2.2\n목표: \n0% → 100%',
      },
    ];
    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /** 브레인스토밍 템플릿 */
  private createBrainstormData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'center',
        type: 'text',
        x: 340,
        y: 240,
        width: 320,
        height: 80,
        text: '💡 핵심 주제\n여기에 작성',
        color: '4',
      },
      {
        id: 'idea1',
        type: 'text',
        x: 60,
        y: 80,
        width: 200,
        height: 70,
        text: '아이디어 1\n',
        color: '5',
      },
      {
        id: 'idea2',
        type: 'text',
        x: 740,
        y: 80,
        width: 200,
        height: 70,
        text: '아이디어 2\n',
        color: '1',
      },
      {
        id: 'idea3',
        type: 'text',
        x: 60,
        y: 300,
        width: 200,
        height: 70,
        text: '아이디어 3\n',
        color: '2',
      },
      {
        id: 'idea4',
        type: 'text',
        x: 740,
        y: 300,
        width: 200,
        height: 70,
        text: '아이디어 4\n',
        color: '3',
      },
      {
        id: 'idea5',
        type: 'text',
        x: 60,
        y: 460,
        width: 200,
        height: 70,
        text: '아이디어 5\n',
        color: '6',
      },
      {
        id: 'idea6',
        type: 'text',
        x: 740,
        y: 460,
        width: 200,
        height: 70,
        text: '아이디어 6\n',
        color: '4',
      },
    ];
    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'center', toNode: 'idea1', toEnd: 'none' },
      { id: 'e2', fromNode: 'center', toNode: 'idea2', toEnd: 'none' },
      { id: 'e3', fromNode: 'center', toNode: 'idea3', toEnd: 'none' },
      { id: 'e4', fromNode: 'center', toNode: 'idea4', toEnd: 'none' },
      { id: 'e5', fromNode: 'center', toNode: 'idea5', toEnd: 'none' },
      { id: 'e6', fromNode: 'center', toNode: 'idea6', toEnd: 'none' },
    ];
    return { nodes, edges, viewport: { x: 0, y: 0, zoom: 0.8 } };
  }

  /** 프로젝트 로드맵 템플릿 */
  private createProjectRoadmapData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'title',
        type: 'text',
        x: 300,
        y: 10,
        width: 500,
        height: 50,
        text: '🗺️ 프로젝트 로드맵',
        color: '1',
      },
      {
        id: 'q1h',
        type: 'text',
        x: 20,
        y: 80,
        width: 200,
        height: 40,
        text: 'Q1 (1~3월)',
        color: '2',
      },
      {
        id: 'q2h',
        type: 'text',
        x: 240,
        y: 80,
        width: 200,
        height: 40,
        text: 'Q2 (4~6월)',
        color: '3',
      },
      {
        id: 'q3h',
        type: 'text',
        x: 460,
        y: 80,
        width: 200,
        height: 40,
        text: 'Q3 (7~9월)',
        color: '4',
      },
      {
        id: 'q4h',
        type: 'text',
        x: 680,
        y: 80,
        width: 200,
        height: 40,
        text: 'Q4 (10~12월)',
        color: '5',
      },
      {
        id: 'm1',
        type: 'text',
        x: 20,
        y: 140,
        width: 200,
        height: 80,
        text: '📌 마일스톤 1\n기능: ',
        color: '2',
      },
      {
        id: 'm2',
        type: 'text',
        x: 240,
        y: 140,
        width: 200,
        height: 80,
        text: '📌 마일스톤 2\n기능: ',
        color: '3',
      },
      {
        id: 'm3',
        type: 'text',
        x: 460,
        y: 140,
        width: 200,
        height: 80,
        text: '📌 마일스톤 3\n기능: ',
        color: '4',
      },
      {
        id: 'm4',
        type: 'text',
        x: 680,
        y: 140,
        width: 200,
        height: 80,
        text: '📌 마일스톤 4\n기능: ',
        color: '5',
      },
    ];
    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /** 유저저니맵 (한국어) 템플릿 */
  private createKoreanUserJourneyData(): TemplateCanvasData {
    const stages = ['인지', '탐색', '구매', '사용', '재방문'];
    const rows = ['행동', '감정', '불만', '기회'];
    const nodes: CanvasNode[] = [
      {
        id: 'title',
        type: 'text',
        x: 250,
        y: 10,
        width: 600,
        height: 50,
        text: '🗺️ 유저저니맵',
        color: '1',
      },
      {
        id: 'persona_lbl',
        type: 'text',
        x: 20,
        y: 70,
        width: 140,
        height: 40,
        text: '페르소나',
        color: '1',
      },
      ...stages.map((s, i) => ({
        id: `stage${i}`,
        type: 'text' as const,
        x: 180 + i * 160,
        y: 70,
        width: 150,
        height: 40,
        text: s,
        color: '2',
      })),
      ...rows.flatMap((row, ri) => [
        {
          id: `row${ri}_lbl`,
          type: 'text' as const,
          x: 20,
          y: 130 + ri * 100,
          width: 140,
          height: 80,
          text: row,
        },
        ...stages.map((_, si) => ({
          id: `cell_${ri}_${si}`,
          type: 'text' as const,
          x: 180 + si * 160,
          y: 130 + ri * 100,
          width: 150,
          height: 80,
          text: '',
        })),
      ]),
    ];
    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 0.8 } };
  }

  /** 제품 로드맵 템플릿 */
  private createProductRoadmapData(): TemplateCanvasData {
    const nodes: CanvasNode[] = [
      {
        id: 'title',
        type: 'text',
        x: 300,
        y: 10,
        width: 500,
        height: 50,
        text: '🚀 제품 로드맵',
        color: '1',
      },
      {
        id: 'now_h',
        type: 'text',
        x: 20,
        y: 80,
        width: 260,
        height: 40,
        text: '⚡ Now (이번 달)',
        color: '2',
      },
      {
        id: 'next_h',
        type: 'text',
        x: 300,
        y: 80,
        width: 260,
        height: 40,
        text: '📅 Next (1~3개월)',
        color: '3',
      },
      {
        id: 'later_h',
        type: 'text',
        x: 580,
        y: 80,
        width: 260,
        height: 40,
        text: '🔮 Later (3개월+)',
        color: '5',
      },
      {
        id: 'f1',
        type: 'text',
        x: 20,
        y: 140,
        width: 260,
        height: 80,
        text: '✅ 기능 1\n우선순위: 높음\n담당: ',
        color: '2',
      },
      {
        id: 'f2',
        type: 'text',
        x: 300,
        y: 140,
        width: 260,
        height: 80,
        text: '🔄 기능 2\n우선순위: 중간\n담당: ',
        color: '3',
      },
      {
        id: 'f3',
        type: 'text',
        x: 580,
        y: 140,
        width: 260,
        height: 80,
        text: '💭 기능 3\n우선순위: 낮음\n담당: ',
        color: '5',
      },
      {
        id: 'f4',
        type: 'text',
        x: 20,
        y: 240,
        width: 260,
        height: 80,
        text: '✅ 기능 4\n우선순위: 높음\n담당: ',
        color: '2',
      },
      {
        id: 'f5',
        type: 'text',
        x: 300,
        y: 240,
        width: 260,
        height: 80,
        text: '🔄 기능 5\n우선순위: 중간\n담당: ',
        color: '3',
      },
      {
        id: 'f6',
        type: 'text',
        x: 580,
        y: 240,
        width: 260,
        height: 80,
        text: '💭 기능 6\n우선순위: 낮음\n담당: ',
        color: '5',
      },
    ];
    return { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  }

  /**
   * Clean up created data
   */
  async cleanup(manager: EntityManager): Promise<void> {
    if (this.createdTemplateIds.length > 0) {
      await manager.delete(CanvasTemplate, this.createdTemplateIds);
      this.createdTemplateIds = [];
    }
  }
}

export default TemplateSeed;
