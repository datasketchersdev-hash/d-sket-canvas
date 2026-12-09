import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { MeetingService } from '../meeting.service';
import { MeetingSession } from '../../../entities/meeting-session.entity';
import { MeetingTranscript } from '../../../entities/meeting-transcript.entity';
import { CreditService } from '../../credit/credit.service';
import { Canvas } from '../../../entities/canvas.entity';
import { StorageService } from '../../../common/storage/storage.service';

/**
 * #52: Transcript full-text search unit tests
 *
 * Tests the searchTranscripts method of MeetingService.
 * PostgreSQL-specific functions (ts_rank, ts_headline) are mocked
 * since unit tests don't connect to a real database.
 */
describe('MeetingService — searchTranscripts', () => {
  let service: MeetingService;

  // Query builder mock chain
  const mockQb = {
    innerJoin: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getCount: jest.fn(),
    getRawAndEntities: jest.fn(),
  };

  const mockTranscriptRepo = {
    createQueryBuilder: jest.fn(() => mockQb),
  };
  const mockSessionRepo = {};
  const mockConfigService = {
    get: jest.fn((key: string, fallback?): string => fallback ?? null),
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
    mockConfigService.get.mockImplementation((key: string, fallback?): string => fallback ?? null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingService,
        { provide: getRepositoryToken(MeetingSession), useValue: mockSessionRepo },
        { provide: getRepositoryToken(MeetingTranscript), useValue: mockTranscriptRepo },
        { provide: getRepositoryToken(Canvas), useValue: {} },
        { provide: DataSource, useValue: mockDataSource },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: CreditService, useValue: mockCreditService },
        { provide: StorageService, useValue: mockStorageService },
      ],
    }).compile();
    service = module.get<MeetingService>(MeetingService);
  });

  it('should return empty result for empty query', async () => {
    const result = await service.searchTranscripts('user-1', '');
    expect(result).toEqual({ items: [], total: 0, page: 1, limit: 20 });
    expect(mockTranscriptRepo.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('should return empty result for whitespace-only query', async () => {
    const result = await service.searchTranscripts('user-1', '   ');
    expect(result).toEqual({ items: [], total: 0, page: 1, limit: 20 });
  });

  it('should strip special characters and build tsquery', async () => {
    mockQb.getCount.mockResolvedValue(1);
    mockQb.getRawAndEntities.mockResolvedValue({
      raw: [
        {
          rank: '0.5',
          highlight: '검색 <mark>결과</mark>',
          s_canvasId: 'canvas-1',
        },
      ],
      entities: [
        {
          id: 't-1',
          sessionId: 's-1',
          speakerName: 'Speaker',
          text: '검색 결과 원문',
          startMs: 1000,
          endMs: 2000,
          createdAt: new Date('2026-01-01'),
        },
      ],
    });

    const result = await service.searchTranscripts('user-1', '검색! 결과@');

    // tsquery should be sanitized: 검색:* & 결과:*
    expect(mockQb.where).toHaveBeenCalledWith(expect.stringContaining('@@ to_tsquery'), {
      tsQuery: '검색:* & 결과:*',
    });
    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].highlight).toBe('검색 <mark>결과</mark>');
    expect(result.items[0].rank).toBe(0.5);
  });

  it('should filter by canvasId when provided', async () => {
    mockQb.getCount.mockResolvedValue(0);
    mockQb.getRawAndEntities.mockResolvedValue({ raw: [], entities: [] });

    await service.searchTranscripts('user-1', '테스트', { canvasId: 'canvas-99' });

    expect(mockQb.andWhere).toHaveBeenCalledWith('s."canvasId" = :canvasId', {
      canvasId: 'canvas-99',
    });
  });

  it('should apply pagination', async () => {
    mockQb.getCount.mockResolvedValue(50);
    mockQb.getRawAndEntities.mockResolvedValue({ raw: [], entities: [] });

    const result = await service.searchTranscripts('user-1', '회의', { page: 3, limit: 10 });

    expect(mockQb.offset).toHaveBeenCalledWith(20);
    expect(mockQb.limit).toHaveBeenCalledWith(10);
    expect(result.page).toBe(3);
    expect(result.limit).toBe(10);
    expect(result.total).toBe(50);
  });

  it('should enforce max limit of 100', async () => {
    mockQb.getCount.mockResolvedValue(0);
    mockQb.getRawAndEntities.mockResolvedValue({ raw: [], entities: [] });

    await service.searchTranscripts('user-1', '회의', { limit: 999 });

    expect(mockQb.limit).toHaveBeenCalledWith(100);
  });

  it('should scope search to canvases owned by the user', async () => {
    mockQb.getCount.mockResolvedValue(0);
    mockQb.getRawAndEntities.mockResolvedValue({ raw: [], entities: [] });

    await service.searchTranscripts('user-abc', '데이터');

    expect(mockQb.andWhere).toHaveBeenCalledWith('c."ownerId" = :userId', { userId: 'user-abc' });
  });
});
