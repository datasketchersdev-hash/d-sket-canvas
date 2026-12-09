import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MeetingStructuringEvent } from '../../entities/meeting-structuring-event.entity';
import type { StructuringResult } from './structuring/structuring-strategy.interface';
import {
  MEETING_STRUCTURING_EVENT_REPOSITORY,
  MEETING_SESSION_REPOSITORY,
  type IMeetingStructuringEventRepository,
  type IMeetingSessionRepository,
} from './repositories';

export interface StructuringEventDto {
  id: string;
  sessionId: string;
  runIndex: number;
  result: StructuringResult;
  createdAt: string;
  canvasVersion?: number;
}

export function toStructuringEventDto(event: MeetingStructuringEvent): StructuringEventDto {
  const { canvasVersion, submissionHash: _submissionHash, ...result } = event.result;
  return {
    id: event.id,
    sessionId: event.sessionId,
    runIndex: event.runIndex,
    result: result as unknown as StructuringResult,
    createdAt: event.createdAt.toISOString(),
    ...(typeof canvasVersion === 'number' ? { canvasVersion } : {}),
  };
}

@Injectable()
export class MeetingStructuringEventService {
  constructor(
    @Inject(MEETING_STRUCTURING_EVENT_REPOSITORY)
    private readonly repo: IMeetingStructuringEventRepository,
    @Inject(MEETING_SESSION_REPOSITORY)
    private readonly sessionRepo: IMeetingSessionRepository,
  ) {}

  async listEvents(sessionId: string, _userId: string): Promise<StructuringEventDto[]> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException(`Meeting session "${sessionId}" not found`);
    }

    const events = await this.repo.findAll({
      where: { sessionId },
      order: { runIndex: 'ASC' },
    });
    return events.map(toStructuringEventDto);
  }
}
