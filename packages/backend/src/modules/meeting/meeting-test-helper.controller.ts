/**
 * MeetingTestHelperController
 *
 * Dev-only REST endpoints to assist QA / E2E tests in exercising the meeting
 * pipeline without real STT hardware.
 *
 * All routes are guarded by DevOnlyGuard — they return 403 in production.
 *
 * Base path: /api/v1/meeting/test
 */

import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  Logger,
  CanActivate,
  UseGuards,
  Injectable,
  ForbiddenException,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsUUID } from 'class-validator';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MeetingService } from './meeting.service';
import { MeetingDiagramService } from './meeting-diagram.service';
import { TranscriptBufferService } from './transcript-buffer.service';
import { MeetingStructuringPipelineService } from './meeting-structuring-pipeline.service';

// ---------------------------------------------------------------------------
// Guard: blocks all requests in production
// ---------------------------------------------------------------------------

@Injectable()
class DevOnlyGuard implements CanActivate {
  canActivate(): boolean {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Test endpoints are not available in production');
    }
    return true;
  }
}

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

class SimulateTranscriptDto {
  @IsUUID('4')
  sessionId!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

@ApiTags('Meeting / Test Helpers (dev only)')
@ApiBearerAuth('JWT-auth')
@Controller('meeting/test')
@UseGuards(DevOnlyGuard)
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
export class MeetingTestHelperController {
  private readonly logger = new Logger(MeetingTestHelperController.name);

  constructor(
    private readonly meetingService: MeetingService,
    private readonly transcriptBufferService: TranscriptBufferService,
    private readonly structuringPipelineService: MeetingStructuringPipelineService,
    private readonly meetingDiagrams: MeetingDiagramService,
  ) {}

  /**
   * POST /meeting/test/simulate-transcript
   *
   * Injects a text transcript into the pipeline without real STT.
   * Equivalent to what POST /:sessionId/transcript does internally:
   *   1. Saves the text to DB as a transcript segment
   *   2. Adds it to the Redis buffer
   *   3. Checks shouldTrigger and fires the structuring pipeline if needed
   *
   * Returns the buffer word count after insertion and whether structuring was triggered.
   */
  @Post('simulate-transcript')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[DEV] Simulate transcript injection',
    description:
      'Inject a text transcript without STT. ' +
      'Saves to DB, adds to Redis buffer, triggers structuring pipeline if threshold reached. ' +
      'NODE_ENV=production → 403.',
  })
  @ApiBody({ type: SimulateTranscriptDto })
  async simulateTranscript(
    @Body() body: SimulateTranscriptDto,
    @CurrentUser('id') userId: string,
  ): Promise<{
    success: boolean;
    bufferWordCount: number;
    triggered: boolean;
  }> {
    const { sessionId, text } = body;

    if (!text.trim()) {
      throw new BadRequestException('text must not be empty');
    }

    // 1. Persist to DB
    await this.meetingService.addTranscript(sessionId, {
      text,
      startMs: 0,
      endMs: 0,
      confidence: 1,
      speakerId: null,
      speakerName: null,
      speakerColor: null,
      isStructured: false,
    });

    // 2. Push into Redis buffer
    await this.transcriptBufferService.addToBuffer(sessionId, text);
    const bufferWordCount = await this.transcriptBufferService.getBufferWordCount(sessionId);

    // 3. Trigger structuring pipeline if threshold reached
    const shouldTrigger = await this.transcriptBufferService.shouldTrigger(sessionId);
    if (shouldTrigger) {
      this.logger.log(`[${sessionId}] simulate-transcript: threshold reached — running pipeline`);
      void this.meetingDiagrams
        .run(sessionId, userId)
        .catch(err => this.logger.error(`[${sessionId}] pipeline error: ${err}`));
    }

    return { success: true, bufferWordCount, triggered: shouldTrigger };
  }

  /**
   * GET /meeting/test/pipeline-status/:sessionId
   *
   * Returns a snapshot of the pipeline state for the given session:
   *   - transcriptCount      — total DB transcript segments
   *   - bufferWordCount      — words currently in the Redis buffer
   *   - lastTriggerTime      — ISO timestamp of last structuring trigger (null if never)
   *   - structuringRunsCount — number of successful structuring pipeline completions
   */
  @Get('pipeline-status/:sessionId')
  @ApiOperation({
    summary: '[DEV] Get pipeline status for a session',
    description:
      'Returns transcript count, Redis buffer word count, last trigger timestamp, ' +
      'and completed structuring run count. NODE_ENV=production → 403.',
  })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  async getPipelineStatus(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<{
    sessionId: string;
    transcriptCount: number;
    bufferWordCount: number;
    lastTriggerTime: string | null;
    structuringRunsCount: number;
  }> {
    const [transcripts, bufferWordCount, lastTriggerMs, structuringRunsCount] = await Promise.all([
      this.meetingService.getTranscripts(sessionId),
      this.transcriptBufferService.getBufferWordCount(sessionId),
      this.transcriptBufferService.getLastTriggerMs(sessionId),
      this.structuringPipelineService.getStructuringRunsCount(sessionId),
    ]);

    return {
      sessionId,
      transcriptCount: transcripts.length,
      bufferWordCount,
      lastTriggerTime: lastTriggerMs ? new Date(lastTriggerMs).toISOString() : null,
      structuringRunsCount,
    };
  }
}
