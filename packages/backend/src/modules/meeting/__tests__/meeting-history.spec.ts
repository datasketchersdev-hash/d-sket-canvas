import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MeetingService } from '../meeting.service';
import { MeetingSession, MeetingStatus } from '../../../entities/meeting-session.entity';
import { MeetingTranscript } from '../../../entities/meeting-transcript.entity';
import { Canvas } from '../../../entities/canvas.entity';
import { CreditService } from '../../credit/credit.service';
import { StorageService } from '../../../common/storage/storage.service';

/**
 * #104: Meeting history API + diagram snapshot tests
 */
describe('MeetingService — history & snapshots', () => {
  let service: MeetingService;

  const mockQb = {
    leftJoin: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    loadRelationCountAndMap: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getCount: jest.fn(),
    getMany: jest.fn(),
  };

  const mockSessionRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQb),
  };
  const mockTranscriptRepo = { find: jest.fn() };
  const mockCanvasRepo = { findOne: jest.fn() };
  const mockConfigService = {
    get: jest.fn((key: string, fallback?): unknown => fallback ?? null),
  };
  const mockCreditService = { deductCredits: jest.fn() };
  const mockStorageService = {
    uploadBuffer: jest.fn(async () => ({
      key: 'k',
      size: 0,
      mimeType: '',
      filename: '',
      uploadedAt: new Date(),
    })),
    getSignedUrl: jest.fn(async () => 'http://localhost/signed'),
    deleteFile: jest.fn(async () => true),
  };
  const mockDataSource = {};

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingService,
        { provide: getRepositoryToken(MeetingSession), useValue: mockSessionRepo },
        { provide: getRepositoryToken(MeetingTranscript), useValue: mockTranscriptRepo },
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: DataSource, useValue: mockDataSource },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: CreditService, useValue: mockCreditService },
        { provide: StorageService, useValue: mockStorageService },
      ],
    }).compile();
    service = module.get<MeetingService>(MeetingService);
  });

  // -------------------------------------------------------------------------
  // getMeetingHistory
  // -------------------------------------------------------------------------
  describe('getMeetingHistory', () => {
    it('should return paginated meeting list with host info', async () => {
      mockQb.getCount.mockResolvedValue(2);
      mockQb.getMany.mockResolvedValue([
        {
          id: 's1',
          title: 'Sprint Planning',
          status: MeetingStatus.ENDED,
          hostUserId: 'u1',
          host: { id: 'u1', name: 'Alice' },
          language: 'ko',
          totalDurationSeconds: 3600,
          transcriptCount: 42,
          diagramSnapshot: { nodes: [], edges: [] },
          summary: { decisions: ['do X'], nextActions: [], openIssues: [] },
          startedAt: new Date(),
          endedAt: new Date(),
          createdAt: new Date(),
        },
        {
          id: 's2',
          title: 'Retro',
          status: MeetingStatus.ENDED,
          hostUserId: 'u1',
          host: { id: 'u1', name: 'Alice' },
          language: 'en',
          totalDurationSeconds: 1800,
          transcriptCount: 15,
          diagramSnapshot: null,
          summary: null,
          startedAt: new Date(),
          endedAt: new Date(),
          createdAt: new Date(),
        },
      ]);

      const result = await service.getMeetingHistory('canvas-1');

      expect(result.total).toBe(2);
      expect(result.items).toHaveLength(2);
      expect(result.items[0].hostName).toBe('Alice');
      expect(result.items[0].transcriptCount).toBe(42);
      expect(result.items[0].hasDiagramSnapshot).toBe(true);
      expect(result.items[0].hasSummary).toBe(true);
      expect(result.items[1].hasDiagramSnapshot).toBe(false);
      expect(result.items[1].hasSummary).toBe(false);
    });

    it('should filter by status', async () => {
      mockQb.getCount.mockResolvedValue(0);
      mockQb.getMany.mockResolvedValue([]);

      await service.getMeetingHistory('canvas-1', { status: MeetingStatus.ACTIVE });

      expect(mockQb.andWhere).toHaveBeenCalledWith('s.status = :status', { status: 'active' });
    });

    it('should enforce max limit of 100', async () => {
      mockQb.getCount.mockResolvedValue(0);
      mockQb.getMany.mockResolvedValue([]);

      await service.getMeetingHistory('canvas-1', { limit: 500 });

      expect(mockQb.take).toHaveBeenCalledWith(100);
    });
  });

  // -------------------------------------------------------------------------
  // saveDiagramSnapshot
  // -------------------------------------------------------------------------
  describe('saveDiagramSnapshot', () => {
    it('should save snapshot to session', async () => {
      mockSessionRepo.findOne.mockResolvedValue({ id: 's1' });
      const snapshot = {
        nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50, text: 'Hello' }],
        edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2' }],
      };

      await service.saveDiagramSnapshot('s1', snapshot as any);

      expect(mockSessionRepo.update).toHaveBeenCalledWith('s1', { diagramSnapshot: snapshot });
    });

    it('should throw 404 for missing session', async () => {
      mockSessionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.saveDiagramSnapshot('missing', { nodes: [], edges: [] }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // -------------------------------------------------------------------------
  // getDiagramSnapshot
  // -------------------------------------------------------------------------
  describe('getDiagramSnapshot', () => {
    it('should return snapshot data', async () => {
      const snapshot = { nodes: [{ id: 'n1' }], edges: [] };
      mockSessionRepo.findOne.mockResolvedValue({ id: 's1', diagramSnapshot: snapshot });

      const result = await service.getDiagramSnapshot('s1');
      expect(result).toEqual(snapshot);
    });

    it('should return null when no snapshot exists', async () => {
      mockSessionRepo.findOne.mockResolvedValue({ id: 's1', diagramSnapshot: null });

      const result = await service.getDiagramSnapshot('s1');
      expect(result).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // captureDiagramSnapshot
  // -------------------------------------------------------------------------
  describe('captureDiagramSnapshot', () => {
    it('should fetch canvas state and save as snapshot', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({
        id: 'c1',
        nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50 }],
        edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2' }],
      });
      mockSessionRepo.findOne.mockResolvedValue({ id: 's1' });

      await service.captureDiagramSnapshot('s1', 'c1');

      expect(mockCanvasRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'c1' },
        select: ['id', 'nodes', 'edges'],
      });
      expect(mockSessionRepo.update).toHaveBeenCalledWith('s1', {
        diagramSnapshot: expect.objectContaining({
          nodes: expect.any(Array),
          edges: expect.any(Array),
        }),
      });
    });

    it('should no-op when canvas not found', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(null);

      await service.captureDiagramSnapshot('s1', 'missing');
      expect(mockSessionRepo.update).not.toHaveBeenCalled();
    });
  });
});
