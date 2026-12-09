import { DeepPartial } from 'typeorm';
import { MeetingStructuringEvent } from '../../../entities/meeting-structuring-event.entity';
import { IBaseRepository } from '../../../common/database';

export interface IMeetingStructuringEventRepository extends IBaseRepository<MeetingStructuringEvent> {
  /** In-memory entity creation without saving (used with save()). */
  build(data: DeepPartial<MeetingStructuringEvent>): MeetingStructuringEvent;

  /** Persist an already-created or mutated entity. */
  save(entity: MeetingStructuringEvent): Promise<MeetingStructuringEvent>;
}
