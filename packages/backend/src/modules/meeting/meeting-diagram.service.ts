import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Canvas, CanvasEdge, type MeetingTurn } from '../../entities/canvas.entity';
import { CanvasPermissionRole } from '../../entities/canvas-permission.entity';
import { MeetingSession, MeetingStatus } from '../../entities/meeting-session.entity';
import { MeetingStructuringEvent } from '../../entities/meeting-structuring-event.entity';
import { ServerEvents } from '../../gateways/dto/canvas-events.dto';
import { CanvasService } from '../canvas/canvas.service';
import { PermissionService } from '../permission/permission.service';
import { MeetingService } from './meeting.service';
import {
  MeetingStructuringEventService,
  toStructuringEventDto,
  type StructuringEventDto,
} from './meeting-structuring-event.service';
import { MeetingStructuringPipelineService } from './meeting-structuring-pipeline.service';
import { TranscriptBufferService } from './transcript-buffer.service';
import { applyMeetingGraphChange } from './structuring/meeting-graph-change';
import { StructuringLayoutService } from './structuring/structuring-layout.service';
import {
  normalizeStructuringResult,
  parseEdgeCostTable,
  type NormalizeOptions,
} from './structuring/structuring-normalizer';
import { VALID_STRATEGIES, type StructuringResult } from './structuring/structuring-strategy.interface';

type Graph = Pick<Canvas, 'nodes' | 'edges'>;

function ownedElements(events: Array<{ result: StructuringResult | Record<string, unknown> }>) {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  for (const event of events) {
    const result = event.result as unknown as StructuringResult;
    for (const addition of Array.isArray(result.additions) ? result.additions : []) {
      if (!addition || typeof addition.id !== 'string') continue;
      (addition.type === 'node' ? nodeIds : edgeIds).add(addition.id);
    }
    for (const id of Array.isArray(result.removals) ? result.removals : []) {
      nodeIds.delete(id);
      edgeIds.delete(id);
    }
  }
  return { nodeIds, edgeIds };
}

/** Commits meeting results independently of the transport that triggered generation. */
@Injectable()
export class MeetingDiagramService {
  private readonly logger = new Logger(MeetingDiagramService.name);
  private readonly normalizeOptions: NormalizeOptions;

  constructor(
    private readonly meetings: MeetingService,
    private readonly canvases: CanvasService,
    private readonly permissions: PermissionService,
    private readonly pipeline: MeetingStructuringPipelineService,
    private readonly history: MeetingStructuringEventService,
    private readonly buffer: TranscriptBufferService,
    private readonly layout: StructuringLayoutService,
    private readonly events: EventEmitter2,
    config: ConfigService,
  ) {
    this.normalizeOptions = {
      edgeCostTable: parseEdgeCostTable(config.get<string>('EDGE_DEGREE_COST_TABLE', '')),
      ageThresholdMin: parseFloat(config.get<string>('EDGE_AGE_THRESHOLD_MIN', '10')) || 10,
      ageSimilarityOverride: parseFloat(config.get<string>('EDGE_AGE_SIM_OVERRIDE', '0.85')) || 0.85,
    };
  }

  async requireSessionAccess(
    sessionId: string,
    userId: string,
    role: CanvasPermissionRole = CanvasPermissionRole.EDITOR,
  ): Promise<MeetingSession> {
    const session = await this.meetings.getSession(sessionId);
    if (!(await this.permissions.checkCanvasPermission(userId, session.canvasId, role))) {
      throw new ForbiddenException('You do not have permission to access this meeting');
    }
    return session;
  }

  async run(sessionId: string, userId: string, speakerColor?: string, mindmapMode?: boolean): Promise<void> {
    try {
      await this.buffer.withStructuringLock(sessionId, false, () =>
        this.generate(sessionId, userId, false, speakerColor, mindmapMode),
      );
    } catch (error) {
      this.reportFailure(sessionId, error);
    }
  }

  async finish(sessionId: string, userId: string): Promise<void> {
    try {
      await this.buffer.markFinishing(sessionId);
      const finished = await this.buffer.withStructuringLock(sessionId, true, async () => {
        // A recovered claim can be followed by more audio received before ingress stopped.
        while (await this.generate(sessionId, userId, true)) {
          // Drain every batch that was accepted before the meeting closed.
        }
        await this.buffer.clearSession(sessionId).catch(error => {
          this.logger.warn(`[${sessionId}] Could not clear the transcript buffer: ${String(error)}`);
        });
        return true;
      });
      if (!finished) throw new ConflictException('Meeting diagram is still being saved. Retry ending the meeting.');
    } catch (error) {
      this.reportFailure(sessionId, error);
      throw error;
    }
  }

  cancelFinish(sessionId: string): Promise<void> {
    return this.buffer.cancelFinishing(sessionId);
  }

  async submitResult(
    sessionId: string,
    userId: string,
    runIndex: number,
    result: StructuringResult,
  ): Promise<StructuringEventDto> {
    if (!Number.isSafeInteger(runIndex) || runIndex < 0 || runIndex > 2_147_483_647
      || !result || !VALID_STRATEGIES.includes(result.detectedStrategy)
      || !Array.isArray(result.additions) || !result.additions.every(item =>
        item && typeof item.id === 'string' && (item.type === 'node' || item.type === 'edge')
        && item.data && typeof item.data === 'object' && !Array.isArray(item.data))
      || !Array.isArray(result.modifications) || !result.modifications.every(item =>
        item && typeof item.id === 'string' && item.updates && typeof item.updates === 'object'
        && !Array.isArray(item.updates))
      || !Array.isArray(result.removals) || !result.removals.every(id => typeof id === 'string')) {
      throw new BadRequestException('Invalid meeting structuring result');
    }

    const session = await this.requireSessionAccess(sessionId, userId);
    const baseline = await this.canvases.getWritableGraph(session.canvasId, userId);
    const hash = createHash('sha256').update(JSON.stringify(result)).digest('hex');
    const refs = [...result.additions.filter(item => item.type === 'node').map(item => item.data),
      ...result.modifications.map(item => item.updates)].flatMap(data =>
      Array.isArray(data.sourceTranscriptIds) ? data.sourceTranscriptIds.filter((id): id is string => typeof id === 'string') : []);
    const turns = refs.length ? await this.meetings.getTranscriptTurns(sessionId, refs) : [];
    const { event } = await this.commit(session, userId, baseline, result, { runIndex, hash }, undefined, undefined, turns);
    return event;
  }

  private async generate(
    sessionId: string,
    userId: string,
    finish: boolean,
    speakerColor?: string,
    mindmapMode?: boolean,
  ): Promise<boolean> {
    const session = await this.meetings.getSession(sessionId);
    if (session.options?.agendaMode || (!finish && session.status === MeetingStatus.ENDED)) return false;
    const baseline = await this.canvases.getWritableGraph(session.canvasId, userId);
    const history = await this.history.listEvents(sessionId, userId);
    const { nodeIds, edgeIds } = ownedElements(history);
    const existingNodes = baseline.nodes.filter(node => nodeIds.has(node.id));
    const existingEdges = baseline.edges.filter(edge => edgeIds.has(edge.id)).map(this.edgeAliases);
    const mode = mindmapMode ?? (await this.buffer.getMindmapMode(sessionId));
    const loadTurns = (ids: string[]) => ids.length ? this.meetings.getTranscriptTurns(sessionId, ids) : Promise.resolve([]);
    const params = { sessionId, userId, existingNodes, existingEdges, speakerColor, mindmapMode: mode, loadTurns };

    const persist = async (result: StructuringResult, batchId: string, pendingId?: string, turns?: MeetingTurn[]): Promise<boolean> => {
      const normalized = normalizeStructuringResult(
        result, existingNodes, existingEdges, this.logger, sessionId, this.normalizeOptions,
      );
      if (finish) this.layout.applyLayout(normalized, sessionId, mode, existingNodes);
      const { pendingProcessed } = await this.commit(session, userId, baseline, normalized, undefined, batchId, pendingId, turns, !mode);
      return pendingProcessed;
    };
    if (finish) return this.pipeline.flushPendingOnEnd(params, persist);

    const runIndex = await this.pipeline.getStructuringRunsCount(sessionId);
    this.emit(sessionId, ServerEvents.MEETING_STRUCTURING_STARTED, { runIndex });
    const result = await this.pipeline.run(params, persist);
    if ('skipped' in result) {
      this.emit(sessionId, ServerEvents.MEETING_STRUCTURING_SKIPPED, { reason: result.skipped });
    }
    return true;
  }

  private async commit(
    session: MeetingSession,
    userId: string,
    baseline: Graph,
    result: StructuringResult,
    submission?: { runIndex: number; hash: string },
    batchId?: string,
    pendingId?: string,
    turns?: MeetingTurn[],
    chronological = false,
  ): Promise<{ event: StructuringEventDto; pendingProcessed: boolean }> {
    const { value } = await this.canvases.commitGraph(session.canvasId, userId, async (current, tx) => {
      const repo = tx.getRepository(MeetingStructuringEvent);
      const history = await repo.findAll({ where: { sessionId: session.id }, order: { runIndex: 'ASC' } });
      if (submission) {
        const existing = history.find(event => event.runIndex === submission.runIndex);
        if (existing) {
          if (existing.result.submissionHash !== submission.hash) {
            throw new ConflictException('The meeting already has a different result for this run');
          }
          return { value: { event: toStructuringEventDto(existing), publish: false, pendingProcessed: true } };
        }
      }
      // Use the existing private fingerprint field to replay a committed claim after an interrupted Redis acknowledgement.
      const batchHash = batchId ? `transcript:${batchId}` : undefined;
      const submissionHash = batchHash ? (pendingId ? `${batchHash}:${pendingId}` : batchHash) : submission?.hash;
      if (batchHash) {
        const existing = history.find(event => event.result.submissionHash === submissionHash);
        if (existing) return { value: { event: toStructuringEventDto(existing), publish: false, pendingProcessed: true } };
        const earlier = history.find(event => {
          const hash = event.result.submissionHash;
          return typeof hash === 'string' && (hash === batchHash || hash.startsWith(`${batchHash}:`));
        });
        if (earlier) {
          return { value: { event: toStructuringEventDto(earlier), publish: false, pendingProcessed: !pendingId } };
        }
      }

      const runIndex = submission?.runIndex ?? (history.at(-1)?.runIndex ?? -1) + 1;
      const { nodeIds, edgeIds } = ownedElements(history);
      const projected = applyMeetingGraphChange({
        current,
        baseline,
        result,
        ownedNodeIds: nodeIds,
        ownedEdgeIds: edgeIds,
        turns: turns ?? [],
        chronological,
        ...(submission ? {} : { additionPrefix: `meeting-${session.id}-${runIndex}-` }),
      });
      const changed = Boolean(
        projected.result.additions.length || projected.result.modifications.length || projected.result.removals.length,
      );
      const canvasVersion = current.version + Number(changed);
      const graph = { nodes: projected.nodes, edges: projected.edges };
      const saved = await repo.create({
        sessionId: session.id,
        runIndex,
        result: {
          ...projected.result,
          canvasVersion,
          ...(submissionHash ? { submissionHash } : {}),
        },
      });
      const sessionRepo = tx.getRepository(MeetingSession);
      const latest = await sessionRepo.findOneBy({ id: session.id });
      if (latest?.status === MeetingStatus.ENDED && changed) {
        await sessionRepo.update(session.id, { diagramSnapshot: graph });
      }
      return {
        value: { event: toStructuringEventDto(saved), publish: true, pendingProcessed: true },
        ...(changed ? { graph } : {}),
      };
    });

    if (value.publish) {
      this.emit(session.id, 'meeting:structured', {
        eventId: value.event.id,
        runIndex: value.event.runIndex,
        canvasVersion: value.event.canvasVersion,
        result: value.event.result,
      });
    }
    return { event: value.event, pendingProcessed: value.pendingProcessed };
  }

  private edgeAliases(edge: CanvasEdge) {
    return { ...edge, source: edge.fromNode, target: edge.toNode };
  }

  private reportFailure(sessionId: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(`[${sessionId}] Meeting diagram could not be saved: ${message}`);
    this.emit(sessionId, ServerEvents.MEETING_STRUCTURING_FAILED, { error: 'Meeting diagram could not be saved' });
  }

  private emit(sessionId: string, event: string, payload: Record<string, unknown>): void {
    this.events.emit('meeting.diagram.event', { sessionId, event, payload });
  }
}
