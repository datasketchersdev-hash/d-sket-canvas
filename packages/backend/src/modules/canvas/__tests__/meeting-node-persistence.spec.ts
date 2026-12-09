/**
 * meeting-node-persistence.spec.ts
 *
 * #1297: Sequence-2 미팅 다이어그램 노드 영속화 진단 및 수정
 *
 * 테스트 시나리오:
 *   1. 30개 노드 저장 후 조회 — 모두 유지되는지
 *   2. 30개 중 10개 삭제 후 저장 — 20개만 남는지
 *   3. sequence-participant 노드 타입이 저장/검증 통과하는지
 *   4. 대량 meeting 노드 (mixed types) 저장 후 type 손실 없는지
 *   5. Race condition: 동시 저장 시 advisory lock이 직렬화하는지
 *   6. toJSONCanvasNode 변환기에서 sequence-participant 필드 유실 케이스
 */

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BadRequestException } from '@nestjs/common';

import { CanvasService } from '../canvas.service';
import { validateNodes } from '../canvas-node.validator';
import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { CacheService } from '../../../common/cache';
import { PlanLimitService } from '../../subscription/plan-limit.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTextNode(id: string, x = 0, y = 0): CanvasNode {
  return { id, type: 'text', x, y, width: 200, height: 80, text: `Text ${id}` };
}

function makeSequenceParticipantNode(id: string, x = 0, y = 0): CanvasNode {
  return {
    id,
    type: 'sequence-participant',
    x,
    y,
    width: 120,
    height: 60,
    participantName: `Participant ${id}`,
    participantType: 'actor',
    text: `Participant ${id}`,
  };
}

function makeStickyNode(id: string, x = 0, y = 0): CanvasNode {
  return { id, type: 'sticky', x, y, width: 200, height: 100, text: `Note ${id}` };
}

function makeEdge(id: string, fromNode: string, toNode: string): CanvasEdge {
  return { id, fromNode, toNode, fromSide: 'right', toSide: 'left' };
}

/** Create a properly-wired DataSource mock for updateNodes / updateEdges */
function makeDataSourceMock(canvasFixture: Partial<Canvas>, savedResult?: Partial<Canvas>) {
  const mockRepo = {
    createQueryBuilder: jest.fn().mockReturnValue({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(canvasFixture),
    }),
    save: jest
      .fn()
      .mockImplementation((c: Canvas) =>
        Promise.resolve(savedResult ? { ...c, ...savedResult } : { ...c }),
      ),
  };

  const mockManager = {
    query: jest.fn().mockResolvedValue(undefined), // pg_advisory_xact_lock
    getRepository: jest.fn().mockReturnValue(mockRepo),
  };

  const ds = {
    transaction: jest
      .fn()
      .mockImplementation(async (cb: (manager: typeof mockManager) => unknown) => cb(mockManager)),
  };

  return { ds, mockRepo, mockManager };
}

// ---------------------------------------------------------------------------
// Shared mocks
// ---------------------------------------------------------------------------

const mockCacheService = {
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
  invalidateCanvas: jest.fn().mockResolvedValue(undefined),
};

const mockPlanLimitService = {
  getFeatures: jest.fn().mockResolvedValue({
    maxCanvasesPerWorkspace: -1,
    maxTeamMembers: -1,
    maxWorkspaces: -1,
    maxStorageMb: -1,
  }),
};

const USER_ID = 'user-test-1297';
const CANVAS_ID = 'canvas-test-1297';

const baseCanvas: Partial<Canvas> = {
  id: CANVAS_ID,
  name: 'Meeting Canvas',
  ownerId: USER_ID,
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  settings: {
    gridEnabled: true,
    gridSize: 20,
    snapToGrid: false,
    showMinimap: true,
    defaultNodeWidth: 250,
    defaultNodeHeight: 120,
    theme: 'auto',
  },
  status: CanvasStatus.ACTIVE,
  isPublic: false,
  publicSlug: null,
  thumbnailUrl: null,
  version: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
  owner: undefined,
  folder: null,
};

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('#1297 Meeting Node Persistence', () => {
  // ── 1. validateNodes — sequence-participant 타입 허용 ─────────────────────

  describe('validateNodes — sequence-participant 타입', () => {
    it('sequence-participant 노드가 유효성 검사를 통과해야 한다', () => {
      const nodes: CanvasNode[] = [makeSequenceParticipantNode('sp-1', 100, 200)];
      expect(() => validateNodes(nodes)).not.toThrow();
    });

    it('30개의 혼합 타입 노드(text + sticky + sequence-participant)가 모두 통과해야 한다', () => {
      const nodes: CanvasNode[] = [
        ...Array.from({ length: 10 }, (_, i) => makeTextNode(`text-${i}`, i * 50, 0)),
        ...Array.from({ length: 10 }, (_, i) => makeStickyNode(`sticky-${i}`, i * 50, 200)),
        ...Array.from({ length: 10 }, (_, i) =>
          makeSequenceParticipantNode(`seq-${i}`, i * 100, 400),
        ),
      ];
      expect(() => validateNodes(nodes)).not.toThrow();
    });

    it('타입이 누락된 노드는 BadRequestException을 던져야 한다', () => {
      const invalidNode = { id: 'bad', x: 0, y: 0, width: 200, height: 80 } as CanvasNode;
      expect(() => validateNodes([invalidNode])).toThrow(BadRequestException);
    });

    it('알 수 없는 노드 타입은 BadRequestException을 던져야 한다', () => {
      const unknownTypeNode = {
        id: 'bad',
        type: 'unknown-meeting-type',
        x: 0,
        y: 0,
        width: 200,
        height: 80,
      } as unknown as CanvasNode;
      expect(() => validateNodes([unknownTypeNode])).toThrow(BadRequestException);
    });
  });

  // ── 2. updateNodes — 30개 노드 저장 후 전체 유지 ──────────────────────────

  describe('updateNodes — 30개 노드 영속화', () => {
    let service: CanvasService;

    const nodes30: CanvasNode[] = [
      ...Array.from({ length: 10 }, (_, i) => makeTextNode(`text-${i}`, i * 50, 0)),
      ...Array.from({ length: 10 }, (_, i) => makeStickyNode(`sticky-${i}`, i * 50, 200)),
      ...Array.from({ length: 10 }, (_, i) =>
        makeSequenceParticipantNode(`seq-${i}`, i * 100, 400),
      ),
    ];

    beforeEach(async () => {
      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: [], edges: [] };
      const { ds } = makeDataSourceMock(canvasFixture);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      service = module.get<CanvasService>(CanvasService);
    });

    it('30개 노드를 저장하면 응답에 30개 노드가 유지되어야 한다', async () => {
      const result = await service.updateNodes(CANVAS_ID, USER_ID, nodes30);
      expect(result.nodes).toHaveLength(30);
    });

    it('저장된 노드 중 sequence-participant 노드 10개가 모두 포함되어야 한다', async () => {
      const result = await service.updateNodes(CANVAS_ID, USER_ID, nodes30);
      const seqNodes = result.nodes.filter(n => n.type === 'sequence-participant');
      expect(seqNodes).toHaveLength(10);
    });

    it('sequence-participant 노드의 participantName / participantType 필드가 보존되어야 한다', async () => {
      const result = await service.updateNodes(CANVAS_ID, USER_ID, nodes30);
      const seqNode = result.nodes.find(n => n.id === 'seq-0');
      expect(seqNode).toBeDefined();
      expect(seqNode!.participantName).toBe('Participant seq-0');
      expect(seqNode!.participantType).toBe('actor');
    });
  });

  // ── 3. updateNodes — 30개 중 10개 삭제 후 20개만 남는지 ──────────────────

  describe('updateNodes — 노드 부분 삭제 후 잔존 확인', () => {
    let service: CanvasService;

    const initialNodes: CanvasNode[] = Array.from({ length: 30 }, (_, i) =>
      makeSequenceParticipantNode(`sp-${i}`, i * 50, 0),
    );

    beforeEach(async () => {
      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: initialNodes, edges: [] };
      const { ds } = makeDataSourceMock(canvasFixture);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      service = module.get<CanvasService>(CanvasService);
    });

    it('30개 중 10개를 제거하면 저장 후 20개만 남아야 한다', async () => {
      // 처음 20개만 유지
      const remainingNodes = initialNodes.slice(0, 20);
      const result = await service.updateNodes(CANVAS_ID, USER_ID, remainingNodes);
      expect(result.nodes).toHaveLength(20);
    });

    it('삭제된 노드를 참조하는 엣지는 자동으로 제거되어야 한다', async () => {
      // sp-0 → sp-1 엣지 설정 후 sp-0 만 남기면 엣지가 자동 제거
      const initialEdge: CanvasEdge = makeEdge('edge-sp-01', 'sp-0', 'sp-1');
      const canvasWithEdge: Partial<Canvas> = {
        ...baseCanvas,
        nodes: initialNodes,
        edges: [initialEdge],
      };
      const { ds } = makeDataSourceMock(canvasWithEdge);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      const svc = module.get<CanvasService>(CanvasService);

      // sp-1 삭제 → 엣지 참조가 dangling됨 → BE가 자동 제거해야 함
      const nodesWithoutSp1 = initialNodes.filter(n => n.id !== 'sp-1');
      const result = await svc.updateNodes(CANVAS_ID, USER_ID, nodesWithoutSp1);

      expect(result.edges).toHaveLength(0);
    });
  });

  // ── 4. Race condition — advisory lock이 동시 요청을 직렬화하는지 ───────────

  describe('updateNodes — advisory lock 동시성 제어', () => {
    it('두 번의 연속 updateNodes 호출에서 advisory lock이 요청되어야 한다', async () => {
      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: [], edges: [] };
      const { ds, mockManager } = makeDataSourceMock(canvasFixture);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      const service = module.get<CanvasService>(CanvasService);
      const nodes = [makeTextNode('t-1', 0, 0)];

      await service.updateNodes(CANVAS_ID, USER_ID, nodes);
      await service.updateNodes(CANVAS_ID, USER_ID, nodes);

      // advisory lock SQL이 각 호출마다 실행되어야 함 (2회)
      expect(mockManager.query).toHaveBeenCalledTimes(2);
      expect(mockManager.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `canvas:update:${CANVAS_ID}`,
      ]);
    });

    it('updateNodes는 전체 nodes 배열을 replace한다 (partial merge 아님)', async () => {
      const initialNodes: CanvasNode[] = [
        makeTextNode('existing-1', 0, 0),
        makeTextNode('existing-2', 50, 0),
      ];
      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: initialNodes, edges: [] };
      const { ds } = makeDataSourceMock(canvasFixture);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      const service = module.get<CanvasService>(CanvasService);

      // 새 노드 배열만 전달 — 기존 노드가 사라져야 함
      const newNodes: CanvasNode[] = [makeSequenceParticipantNode('new-sp-1', 100, 100)];
      const result = await service.updateNodes(CANVAS_ID, USER_ID, newNodes);

      // Full replace: existing-1, existing-2는 제거되고 new-sp-1만 남아야 함
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].id).toBe('new-sp-1');
    });
  });

  // ── 5. toJSONCanvasNode 변환기 — sequence-participant 필드 유실 진단 ───────

  describe('FE toJSONCanvasNode 변환 진단 (BE 수신 payload 검증)', () => {
    /**
     * 진단 포인트 (케이스 C):
     *
     * useEditorAutoSave → updateCanvasApi → toJSONCanvasNode(node)
     *
     * toJSONCanvasNode는 아래 조건으로 text 필드를 포함한다:
     *   const hasText = nodeType === 'text' || nodeType === 'sticky';
     *
     * sequence-participant는 hasText=false이므로 text 필드가 제거된다.
     * 그러나 participantName / participantType은 JSONCanvasNode 타입에 정의되지 않아
     * 전송 payload에서 누락될 수 있다.
     *
     * BE canvas-node.validator.ts의 validateNodes는 sequence-participant에 대해
     * text 필드 존재 여부를 검사하지 않으므로 저장 자체는 성공한다.
     * 다만 FE에서 participantName/participantType을 toJSONCanvasNode에 포함하지 않으면
     * BE에 해당 필드가 전달되지 않아 DB에서 null로 저장된다.
     *
     * 이 테스트는 BE 레이어 validateNodes가 sequence-participant를 올바르게 처리하는지
     * 검증하며, FE 팀에 participantName/participantType을 payload에 포함할 것을 권고한다.
     */

    it('participantName 없는 sequence-participant 노드도 BE 저장은 성공해야 한다 (필드 누락 허용)', () => {
      // participantName/participantType이 없는 sequence-participant (FE 변환기가 누락한 상황)
      const nodeWithoutParticipantFields: CanvasNode = {
        id: 'sp-no-fields',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 120,
        height: 60,
        // participantName: undefined (FE toJSONCanvasNode가 누락한 경우)
        // participantType: undefined
      };

      // BE validateNodes는 이를 허용해야 한다 (optional fields)
      expect(() => validateNodes([nodeWithoutParticipantFields])).not.toThrow();
    });

    it('participantName이 포함된 sequence-participant는 BE 저장 후 값이 보존되어야 한다', async () => {
      const spNode: CanvasNode = {
        id: 'sp-with-fields',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 120,
        height: 60,
        participantName: 'Backend System',
        participantType: 'system',
        text: 'Backend System',
      };

      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: [], edges: [] };
      const { ds } = makeDataSourceMock(canvasFixture);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: mockCacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      const service = module.get<CanvasService>(CanvasService);
      const result = await service.updateNodes(CANVAS_ID, USER_ID, [spNode]);

      const saved = result.nodes.find(n => n.id === 'sp-with-fields');
      expect(saved).toBeDefined();
      expect(saved!.participantName).toBe('Backend System');
      expect(saved!.participantType).toBe('system');
    });
  });

  // ── 6. 캐시 무효화 — updateNodes 후 stale cache 미반환 확인 ──────────────

  describe('updateNodes — 캐시 무효화', () => {
    it('updateNodes 성공 후 invalidateCanvas가 호출되어야 한다', async () => {
      const canvasFixture: Partial<Canvas> = { ...baseCanvas, nodes: [], edges: [] };
      const { ds } = makeDataSourceMock(canvasFixture);

      const cacheService = {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        del: jest.fn().mockResolvedValue(undefined),
        invalidateCanvas: jest.fn().mockResolvedValue(undefined),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: getRepositoryToken(Canvas), useValue: { findOne: jest.fn() } },
          { provide: CacheService, useValue: cacheService },
          { provide: PlanLimitService, useValue: mockPlanLimitService },
          { provide: DataSource, useValue: ds },
        ],
      }).compile();

      const service = module.get<CanvasService>(CanvasService);
      await service.updateNodes(CANVAS_ID, USER_ID, [makeTextNode('t-1', 0, 0)]);

      expect(cacheService.invalidateCanvas).toHaveBeenCalledWith(CANVAS_ID, USER_ID);
    });
  });
});
