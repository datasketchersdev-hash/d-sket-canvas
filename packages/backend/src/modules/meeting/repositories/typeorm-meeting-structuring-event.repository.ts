import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { MeetingStructuringEvent } from '../../../entities/meeting-structuring-event.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IMeetingStructuringEventRepository } from './meeting-structuring-event.repository.interface';

@Injectable()
export class TypeOrmMeetingStructuringEventRepository
  extends TypeOrmBaseRepository<MeetingStructuringEvent>
  implements IMeetingStructuringEventRepository
{
  constructor(
    @InjectRepository(MeetingStructuringEvent)
    repo: Repository<MeetingStructuringEvent>,
  ) {
    super(repo);
  }

  build(data: DeepPartial<MeetingStructuringEvent>): MeetingStructuringEvent {
    return this.repo.create(data);
  }

  async save(entity: MeetingStructuringEvent): Promise<MeetingStructuringEvent> {
    return this.repo.save(entity);
  }
}
