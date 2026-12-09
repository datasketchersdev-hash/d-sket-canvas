import { DeepPartial } from 'typeorm';
import { MeetingTemplate } from '../../../entities/meeting-template.entity';
import { IBaseRepository } from '../../../common/database';

export interface IMeetingTemplateRepository extends IBaseRepository<MeetingTemplate> {
  /** In-memory entity creation without saving (used with save()). */
  build(data: DeepPartial<MeetingTemplate>): MeetingTemplate;

  /** Persist an already-created or mutated entity. */
  save(entity: MeetingTemplate): Promise<MeetingTemplate>;
}
