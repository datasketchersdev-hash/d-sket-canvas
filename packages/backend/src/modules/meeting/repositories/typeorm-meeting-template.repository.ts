import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { MeetingTemplate } from '../../../entities/meeting-template.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IMeetingTemplateRepository } from './meeting-template.repository.interface';

@Injectable()
export class TypeOrmMeetingTemplateRepository
  extends TypeOrmBaseRepository<MeetingTemplate>
  implements IMeetingTemplateRepository
{
  constructor(
    @InjectRepository(MeetingTemplate)
    repo: Repository<MeetingTemplate>,
  ) {
    super(repo);
  }

  build(data: DeepPartial<MeetingTemplate>): MeetingTemplate {
    return this.repo.create(data);
  }

  async save(entity: MeetingTemplate): Promise<MeetingTemplate> {
    return this.repo.save(entity);
  }
}
