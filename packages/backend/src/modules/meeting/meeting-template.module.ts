/**
 * MeetingTemplateModule (#105)
 *
 * Separate module for meeting templates to avoid circular deps with MeetingModule.
 */

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MeetingTemplate } from '../../entities/meeting-template.entity';
import { MeetingSession } from '../../entities/meeting-session.entity';
import { MeetingTemplateService } from './meeting-template.service';
import { MeetingTemplateController } from './meeting-template.controller';
import { TypeOrmMeetingTemplateRepository } from './repositories/typeorm-meeting-template.repository';
import { TypeOrmMeetingSessionRepository } from './repositories/typeorm-meeting-session.repository';
import { MEETING_TEMPLATE_REPOSITORY, MEETING_SESSION_REPOSITORY } from './repositories/tokens';

@Module({
  imports: [TypeOrmModule.forFeature([MeetingTemplate, MeetingSession])],
  controllers: [MeetingTemplateController],
  providers: [
    MeetingTemplateService,
    TypeOrmMeetingTemplateRepository,
    { provide: MEETING_TEMPLATE_REPOSITORY, useExisting: TypeOrmMeetingTemplateRepository },
    TypeOrmMeetingSessionRepository,
    { provide: MEETING_SESSION_REPOSITORY, useExisting: TypeOrmMeetingSessionRepository },
  ],
  exports: [MeetingTemplateService],
})
export class MeetingTemplateModule {}
