/**
 * MeetingTemplateService Unit Tests — TEST-MEETING-001
 *
 * CRUD: create / getByCanvas / getById / update / delete
 * 권한: owner-only 체크 (getById, update, delete)
 * Carryover: buildStartingState — openIssues 노드 생성
 * linkSession: lastSessionId 업데이트
 */

import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { MeetingTemplateService } from '../meeting-template.service';
import { MeetingTemplate } from '../../../entities/meeting-template.entity';
import { MeetingStatus } from '../../../entities/meeting-session.entity';
import { MEETING_SESSION_REPOSITORY, MEETING_TEMPLATE_REPOSITORY } from '../repositories';

describe('MeetingTemplateService', () => {
  let service: MeetingTemplateService;

  const USER_ID = 'user-owner-001';
  const OTHER_USER_ID = 'user-other-999';
  const CANVAS_ID = 'canvas-001';
  const TEMPLATE_ID = 'template-001';
  const SESSION_ID = 'session-001';

  const baseTemplate = (overrides: Partial<MeetingTemplate> = {}): MeetingTemplate =>
    ({
      id: TEMPLATE_ID,
      ownerId: USER_ID,
      canvasId: CANVAS_ID,
      name: 'Weekly Standup',
      description: 'Team standup template',
      layout: { nodes: [], edges: [] },
      options: {},
      recurrence: 'weekly',
      carryOpenIssues: true,
      lastSessionId: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as MeetingTemplate;

  const mockTemplateRepo = {
    build: jest.fn((data: any) => ({ id: TEMPLATE_ID, isActive: true, ...data })),
    save: jest.fn(async (entity: any) => ({ ...entity })),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(async () => ({ affected: 1 })),
  };

  const mockSessionRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockTemplateRepo.findOne.mockResolvedValue(baseTemplate());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingTemplateService,
        { provide: MEETING_TEMPLATE_REPOSITORY, useValue: mockTemplateRepo },
        { provide: MEETING_SESSION_REPOSITORY, useValue: mockSessionRepo },
      ],
    }).compile();

    service = module.get<MeetingTemplateService>(MeetingTemplateService);
  });

  // ==========================================================================
  // create
  // ==========================================================================

  describe('create', () => {
    it('should create a template with provided fields', async () => {
      const dto = {
        canvasId: CANVAS_ID,
        name: 'Sprint Retro',
        description: 'Retrospective template',
        recurrence: 'biweekly' as any,
        carryOpenIssues: false,
      };

      const result = await service.create(USER_ID, dto);

      expect(mockTemplateRepo.build).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: USER_ID,
          canvasId: CANVAS_ID,
          name: 'Sprint Retro',
          description: 'Retrospective template',
          recurrence: 'biweekly',
          carryOpenIssues: false,
        }),
      );
      expect(mockTemplateRepo.save).toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it('should apply default values for optional fields', async () => {
      await service.create(USER_ID, { canvasId: CANVAS_ID, name: 'Simple' });

      expect(mockTemplateRepo.build).toHaveBeenCalledWith(
        expect.objectContaining({
          description: null,
          layout: { nodes: [], edges: [] },
          options: {},
          recurrence: 'none',
          carryOpenIssues: true,
        }),
      );
    });
  });

  // ==========================================================================
  // getByCanvas
  // ==========================================================================

  describe('getByCanvas', () => {
    it('should return active templates for a canvas ordered by updatedAt DESC', async () => {
      const templates = [baseTemplate(), baseTemplate({ id: 'template-002' })];
      mockTemplateRepo.findAll.mockResolvedValue(templates);

      const result = await service.getByCanvas(CANVAS_ID);

      expect(mockTemplateRepo.findAll).toHaveBeenCalledWith({
        where: { canvasId: CANVAS_ID, isActive: true },
        order: { updatedAt: 'DESC' },
      });
      expect(result).toHaveLength(2);
    });

    it('should return empty array when no active templates', async () => {
      mockTemplateRepo.findAll.mockResolvedValue([]);

      const result = await service.getByCanvas(CANVAS_ID);

      expect(result).toEqual([]);
    });
  });

  // ==========================================================================
  // getById
  // ==========================================================================

  describe('getById', () => {
    it('should return template when owner requests it', async () => {
      const result = await service.getById(TEMPLATE_ID, USER_ID);
      expect(result.id).toBe(TEMPLATE_ID);
    });

    it('should throw NotFoundException when template does not exist', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(null);

      await expect(service.getById('nonexistent', USER_ID)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when non-owner requests', async () => {
      await expect(service.getById(TEMPLATE_ID, OTHER_USER_ID)).rejects.toThrow(ForbiddenException);
    });
  });

  // ==========================================================================
  // update
  // ==========================================================================

  describe('update', () => {
    it('should update allowed fields and save', async () => {
      const dto = { name: 'Updated Name', recurrence: 'monthly' as any };
      mockTemplateRepo.save.mockResolvedValue({ ...baseTemplate(), ...dto });

      const result = await service.update(TEMPLATE_ID, USER_ID, dto);

      expect(mockTemplateRepo.save).toHaveBeenCalled();
      expect(result.name).toBe('Updated Name');
    });

    it('should throw ForbiddenException when non-owner tries to update', async () => {
      await expect(service.update(TEMPLATE_ID, OTHER_USER_ID, { name: 'Hack' })).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ==========================================================================
  // delete (soft delete)
  // ==========================================================================

  describe('delete', () => {
    it('should set isActive to false (soft delete)', async () => {
      await service.delete(TEMPLATE_ID, USER_ID);

      expect(mockTemplateRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
      );
    });

    it('should throw ForbiddenException when non-owner tries to delete', async () => {
      await expect(service.delete(TEMPLATE_ID, OTHER_USER_ID)).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when template does not exist', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(null);

      await expect(service.delete(TEMPLATE_ID, USER_ID)).rejects.toThrow(NotFoundException);
    });
  });

  // ==========================================================================
  // buildStartingState
  // ==========================================================================

  describe('buildStartingState', () => {
    it('should return empty carryoverNodes when carryOpenIssues is false', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(baseTemplate({ carryOpenIssues: false }));

      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);

      expect(result.carryoverNodes).toEqual([]);
      expect(result.openIssues).toEqual([]);
    });

    it('should return empty carryoverNodes when no lastSessionId', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(
        baseTemplate({ carryOpenIssues: true, lastSessionId: null }),
      );

      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);

      expect(result.carryoverNodes).toEqual([]);
      expect(result.openIssues).toEqual([]);
    });

    it('should build carryover nodes from last session open issues', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(
        baseTemplate({ carryOpenIssues: true, lastSessionId: SESSION_ID }),
      );
      mockSessionRepo.findOne.mockResolvedValue({
        id: SESSION_ID,
        status: MeetingStatus.ENDED,
        summary: {
          decisions: ['Use TypeScript'],
          nextActions: ['Set up CI'],
          openIssues: ['Budget unclear', 'Timeline TBD'],
        },
      });

      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);

      expect(result.openIssues).toEqual(['Budget unclear', 'Timeline TBD']);
      expect(result.carryoverNodes).toHaveLength(2);
      expect(result.carryoverNodes[0]).toMatchObject({
        type: 'text',
        data: expect.objectContaining({ text: '[미결] Budget unclear' }),
      });
      expect(result.carryoverNodes[1]).toMatchObject({
        data: expect.objectContaining({ text: '[미결] Timeline TBD' }),
      });
    });

    it('should return empty arrays when last session has no summary', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(
        baseTemplate({ carryOpenIssues: true, lastSessionId: SESSION_ID }),
      );
      mockSessionRepo.findOne.mockResolvedValue({
        id: SESSION_ID,
        status: MeetingStatus.ENDED,
        summary: null,
      });

      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);

      expect(result.carryoverNodes).toEqual([]);
      expect(result.openIssues).toEqual([]);
    });

    it('does not carry over issues from a session outside the template canvas', async () => {
      mockTemplateRepo.findOne.mockResolvedValue(
        baseTemplate({ carryOpenIssues: true, lastSessionId: SESSION_ID }),
      );
      mockSessionRepo.findOne.mockResolvedValue(null);

      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);

      expect(mockSessionRepo.findOne).toHaveBeenCalledWith({
        where: { id: SESSION_ID, canvasId: CANVAS_ID },
      });
      expect(result.carryoverNodes).toEqual([]);
      expect(result.openIssues).toEqual([]);
    });

    it('should include the template in the result', async () => {
      const result = await service.buildStartingState(TEMPLATE_ID, USER_ID);
      expect(result.template).toBeDefined();
      expect(result.template.id).toBe(TEMPLATE_ID);
    });
  });

  // ==========================================================================
  // linkSession
  // ==========================================================================

  describe('linkSession', () => {
    it('should update lastSessionId on the template', async () => {
      await service.linkSession(TEMPLATE_ID, SESSION_ID);

      expect(mockTemplateRepo.update).toHaveBeenCalledWith(TEMPLATE_ID, {
        lastSessionId: SESSION_ID,
      });
    });
  });
});
