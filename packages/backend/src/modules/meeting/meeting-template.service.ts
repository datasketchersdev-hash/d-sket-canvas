/**
 * MeetingTemplateService (#105)
 *
 * CRUD for recurring meeting templates + open issue carryover.
 */

import { Injectable, Logger, NotFoundException, ForbiddenException, Inject } from '@nestjs/common';
import { MeetingTemplate } from '../../entities/meeting-template.entity';
import { MeetingSession } from '../../entities/meeting-session.entity';
import { CreateMeetingTemplateDto } from './dto/meeting-template.dto';
import {
  MEETING_TEMPLATE_REPOSITORY,
  MEETING_SESSION_REPOSITORY,
  IMeetingTemplateRepository,
  IMeetingSessionRepository,
} from './repositories';

/** Exported type alias for the update payload — used by controllers to avoid `any`. */
export type UpdateMeetingTemplatePayload = Partial<{
  name: string;
  description: string;
  layout: MeetingTemplate['layout'];
  options: MeetingTemplate['options'];
  recurrence: MeetingTemplate['recurrence'];
  carryOpenIssues: boolean;
}>;

@Injectable()
export class MeetingTemplateService {
  private readonly logger = new Logger(MeetingTemplateService.name);

  constructor(
    @Inject(MEETING_TEMPLATE_REPOSITORY)
    private readonly templateRepo: IMeetingTemplateRepository,
    @Inject(MEETING_SESSION_REPOSITORY)
    private readonly sessionRepo: IMeetingSessionRepository,
  ) {}

  // ── CRUD ──────────────────────────────────────────────────────────────────

  async create(userId: string, dto: CreateMeetingTemplateDto): Promise<MeetingTemplate> {
    const template = this.templateRepo.build({
      ownerId: userId,
      canvasId: dto.canvasId,
      name: dto.name,
      description: dto.description ?? null,
      layout: (dto.layout as MeetingTemplate['layout']) ?? { nodes: [], edges: [] },
      options: (dto.options as MeetingTemplate['options']) ?? {},
      recurrence: (dto.recurrence ?? 'none') as MeetingTemplate['recurrence'],
      carryOpenIssues: dto.carryOpenIssues ?? true,
    });

    const saved = await this.templateRepo.save(template);
    this.logger.log(`Meeting template created: ${saved.id} (${saved.name})`);
    return saved;
  }

  async getByCanvas(canvasId: string): Promise<MeetingTemplate[]> {
    return this.templateRepo.findAll({
      where: { canvasId, isActive: true },
      order: { updatedAt: 'DESC' },
    });
  }

  async getById(templateId: string, userId: string): Promise<MeetingTemplate> {
    const template = await this.templateRepo.findOne({ where: { id: templateId } });
    if (!template) throw new NotFoundException(`Meeting template not found: ${templateId}`);
    if (template.ownerId !== userId) throw new ForbiddenException('Not your template');
    return template;
  }

  async update(
    templateId: string,
    userId: string,
    dto: UpdateMeetingTemplatePayload,
  ): Promise<MeetingTemplate> {
    const template = await this.getById(templateId, userId);
    Object.assign(template, dto);
    return this.templateRepo.save(template);
  }

  async delete(templateId: string, userId: string): Promise<void> {
    const template = await this.getById(templateId, userId);
    template.isActive = false;
    await this.templateRepo.save(template);
  }

  // ── Carryover: load open issues from last session ────────────────────────

  /**
   * Build the starting state for a new meeting from this template.
   * Includes the template's base layout + open issues from the previous session.
   */
  async buildStartingState(
    templateId: string,
    userId: string,
  ): Promise<{
    template: MeetingTemplate;
    carryoverNodes: Array<Record<string, unknown>>;
    openIssues: string[];
  }> {
    const template = await this.getById(templateId, userId);

    const carryoverNodes: Array<Record<string, unknown>> = [];
    const openIssues: string[] = [];

    if (template.carryOpenIssues && template.lastSessionId) {
      const lastSession = await this.sessionRepo.findOne({
        where: { id: template.lastSessionId, canvasId: template.canvasId },
      });

      if (lastSession?.summary?.openIssues) {
        openIssues.push(...lastSession.summary.openIssues);

        // Create carryover nodes from open issues
        const baseX = 50;
        let y = 50;
        for (const issue of lastSession.summary.openIssues) {
          carryoverNodes.push({
            id: `carryover-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'text',
            data: {
              text: `[미결] ${issue}`,
              type: 'text',
              diagramRole: 'mindmap-branch',
              depth: 1,
              color: '4', // red
            },
            position: { x: baseX, y },
            width: 250,
            height: 48,
          });
          y += 70;
        }
      }
    }

    return { template, carryoverNodes, openIssues };
  }

  /**
   * After a meeting ends, link it to the template for next carryover.
   */
  async linkSession(templateId: string, sessionId: string): Promise<void> {
    await this.templateRepo.update(templateId, { lastSessionId: sessionId });
    this.logger.log(`Template ${templateId} linked to session ${sessionId}`);
  }
}
