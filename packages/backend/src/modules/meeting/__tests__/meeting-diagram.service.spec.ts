import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import type { ITransactionalManager } from '../../../common/database';
import type { Canvas, CanvasNode } from '../../../entities/canvas.entity';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import { MeetingSession, MeetingStatus } from '../../../entities/meeting-session.entity';
import { MeetingStructuringEvent } from '../../../entities/meeting-structuring-event.entity';
import { CanvasService } from '../../canvas/canvas.service';
import { PermissionService } from '../../permission/permission.service';
import { MeetingDiagramService } from '../meeting-diagram.service';
import { MeetingService } from '../meeting.service';
import { MeetingStructuringEventService } from '../meeting-structuring-event.service';
import { MeetingStructuringPipelineService } from '../meeting-structuring-pipeline.service';
import { StructuringLayoutService } from '../structuring/structuring-layout.service';
import type { StructuringResult } from '../structuring/structuring-strategy.interface';
import { TranscriptBufferService } from '../transcript-buffer.service';

const sessionId = 'session-1';
const canvasId = 'canvas-1';
const userId = 'editor-1';
type Graph = Pick<Canvas, 'nodes' | 'edges'>;
type VersionedGraph = Graph & Pick<Canvas, 'version'>;
type PrepareGraph = Parameters<CanvasService['commitGraph']>[2];
type CommitResult = Parameters<MeetingStructuringPipelineService['run']>[1];

function modelResult(): StructuringResult {
  return {
    detectedStrategy: 'decision-tree',
    additions: [{ id: 'decision', type: 'node', data: { label: 'Release Thursday', role: 'decision' } }],
    modifications: [],
    removals: [],
  };
}

async function setup(options: {
  baseline?: VersionedGraph;
  current?: VersionedGraph;
  status?: MeetingStatus;
  previous?: MeetingStructuringEvent[];
  commitError?: Error;
} = {}) {
  const session = { id: sessionId, canvasId, status: options.status ?? MeetingStatus.ACTIVE };
  const baseline = options.baseline ?? { nodes: [], edges: [], version: 7 };
  let current = options.current ?? baseline;
  const durableEvents = [...options.previous ?? []];
  const storedGraphs: Graph[] = [];
  const commitCompleted = jest.fn();
  const updateSnapshot = jest.fn();
  const emit = jest.fn();
  const clearSession = jest.fn(async () => undefined);
  const getWritableGraph = jest.fn(async () => baseline);
  const checkCanvasPermission = jest.fn(async () => true);
  const run = jest.fn();
  const flushPendingOnEnd = jest.fn();
  const applyLayout = jest.fn();
  let commitError = options.commitError;

  const commitGraph = jest.fn(async (_canvas: string, _user: string, prepare: PrepareGraph) => {
    const pendingEvents: MeetingStructuringEvent[] = [];
    const historyRepo = {
      findAll: async () => durableEvents,
      create: async (data: Partial<MeetingStructuringEvent>) => {
        const event = Object.assign(new MeetingStructuringEvent(), data, {
          id: `event-${durableEvents.length + 1}`,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        });
        pendingEvents.push(event);
        return event;
      },
    };
    const tx = {
      getRepository: jest.fn(entity => entity === MeetingStructuringEvent
        ? historyRepo
        : { findOneBy: async () => session, update: updateSnapshot }),
    } as unknown as ITransactionalManager;
    const prepared = await prepare(current, tx);
    if (commitError) {
      const error = commitError;
      commitError = undefined;
      throw error;
    }
    if (prepared.graph) {
      storedGraphs.push(prepared.graph);
      current = { ...prepared.graph, version: current.version + 1 };
    }
    durableEvents.push(...pendingEvents);
    commitCompleted();
    return { value: prepared.value, version: current.version };
  });

  const module = await Test.createTestingModule({
    providers: [
      MeetingDiagramService,
      { provide: MeetingService, useValue: { getSession: async () => session } },
      { provide: CanvasService, useValue: { getWritableGraph, commitGraph } },
      { provide: PermissionService, useValue: { checkCanvasPermission } },
      { provide: MeetingStructuringPipelineService, useValue: {
        run, flushPendingOnEnd, getStructuringRunsCount: async () => 0,
      } },
      { provide: MeetingStructuringEventService, useValue: { listEvents: async () => durableEvents } },
      { provide: TranscriptBufferService, useValue: {
        clearSession,
        getMindmapMode: async () => true,
        markFinishing: async () => undefined,
        withStructuringLock: async (_sessionId: string, _final: boolean, work: () => Promise<unknown>) => work(),
      } },
      { provide: StructuringLayoutService, useValue: { applyLayout } },
      { provide: EventEmitter2, useValue: { emit } },
      { provide: ConfigService, useValue: { get: (_key: string, fallback: string) => fallback } },
    ],
  }).compile();
  return {
    service: module.get(MeetingDiagramService), run, flushPendingOnEnd, applyLayout, commitGraph,
    clearSession, getWritableGraph, checkCanvasPermission, durableEvents, storedGraphs, updateSnapshot,
    emit, commitCompleted,
  };
}

describe('MeetingDiagramService', () => {
  it('automatically commits the projected result and preserves a node edited after the model snapshot', async () => {
    const existing: CanvasNode = {
      id: 'prior-decision', type: 'text', text: 'Previous decision', x: 0, y: 0, width: 200, height: 100,
    };
    const edited = { ...existing, text: 'Edited by a participant' };
    const previous = Object.assign(new MeetingStructuringEvent(), {
      runIndex: 0,
      result: { ...modelResult(), additions: [{ id: existing.id, type: 'node', data: {} }] },
    });
    const fixture = await setup({
      previous: [previous],
      baseline: { nodes: [existing], edges: [], version: 10 },
      current: { nodes: [edited], edges: [], version: 11 },
    });
    const result = modelResult();
    result.modifications.push({ id: existing.id, updates: { text: 'Stale model edit' } });
    fixture.run.mockImplementation(async (_params, commit: CommitResult) => {
      await commit({ ...result, runIndex: 0, snapshotTakenAt: 0 }, 'batch-1');
      return result;
    });

    await fixture.service.run(sessionId, userId, '#112233', false);

    expect(fixture.run).toHaveBeenCalledWith(expect.objectContaining({
      sessionId, userId, existingNodes: [existing], speakerColor: '#112233', mindmapMode: false,
    }), expect.any(Function));
    expect(fixture.commitGraph).toHaveBeenCalledWith(canvasId, userId, expect.any(Function));
    expect(fixture.storedGraphs).toEqual([{
      nodes: [edited, expect.objectContaining({ id: `meeting-${sessionId}-1-decision`, text: 'Release Thursday' })],
      edges: [],
    }]);
    expect(fixture.durableEvents[1]).toMatchObject({
      runIndex: 1, result: { canvasVersion: 12, modifications: [] },
    });
    expect(fixture.emit).toHaveBeenLastCalledWith('meeting.diagram.event', {
      sessionId, event: 'meeting:structured', payload: expect.objectContaining({
        eventId: 'event-2', runIndex: 1, canvasVersion: 12,
      }),
    });
    expect(fixture.commitCompleted.mock.invocationCallOrder[0]).toBeLessThan(fixture.emit.mock.invocationCallOrder[1]!);
  });

  it('commits the final flush through the same graph transaction and updates the ended meeting snapshot', async () => {
    const fixture = await setup({ status: MeetingStatus.ENDED });
    fixture.flushPendingOnEnd.mockImplementationOnce(async (_params, commit: CommitResult) => {
      await commit({ ...modelResult(), runIndex: 0, snapshotTakenAt: 0 }, 'batch-1');
      return true;
    }).mockResolvedValue(false);

    await fixture.service.finish(sessionId, userId);

    expect(fixture.run).not.toHaveBeenCalled();
    expect(fixture.flushPendingOnEnd).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId, userId, mindmapMode: true }), expect.any(Function),
    );
    expect(fixture.applyLayout).toHaveBeenCalledWith(expect.any(Object), sessionId, true, []);
    expect(fixture.commitGraph).toHaveBeenCalledWith(canvasId, userId, expect.any(Function));
    expect(fixture.updateSnapshot).toHaveBeenCalledWith(sessionId, { diagramSnapshot: fixture.storedGraphs[0] });
    expect(fixture.durableEvents[0]).toMatchObject({ runIndex: 0, result: { canvasVersion: 8 } });
    expect(fixture.clearSession).toHaveBeenCalledWith(sessionId);
    expect(fixture.commitCompleted.mock.invocationCallOrder[0]).toBeLessThan(fixture.clearSession.mock.invocationCallOrder[0]!);
  });

  it('replays the same manual submission without a duplicate commit and rejects a different result for that run', async () => {
    const fixture = await setup();
    const result = modelResult();
    const first = await fixture.service.submitResult(sessionId, userId, 3, result);
    const replay = await fixture.service.submitResult(sessionId, userId, 3, structuredClone(result));
    const mismatch = modelResult();
    mismatch.additions[0]!.data.label = 'Different release date';

    await expect(fixture.service.submitResult(sessionId, userId, 3, mismatch)).rejects.toThrow(ConflictException);

    expect(fixture.checkCanvasPermission).toHaveBeenCalledWith(userId, canvasId, CanvasPermissionRole.EDITOR);
    expect(replay).toEqual(first);
    expect(first).toMatchObject({ runIndex: 3, canvasVersion: 8 });
    expect(first.result).not.toHaveProperty('submissionHash');
    expect(fixture.storedGraphs).toHaveLength(1);
    expect(fixture.durableEvents).toHaveLength(1);
    expect(fixture.emit).toHaveBeenCalledTimes(1);
  });

  it('stops on denied access and publishes no success or durable row when the graph commit fails', async () => {
    const denied = await setup();
    denied.checkCanvasPermission.mockResolvedValue(false);
    await expect(denied.service.submitResult(sessionId, userId, 1, modelResult())).rejects.toThrow(ForbiddenException);
    expect(denied.getWritableGraph).not.toHaveBeenCalled();
    expect(denied.commitGraph).not.toHaveBeenCalled();
    expect(denied.emit).not.toHaveBeenCalled();

    const conflict = await setup({ commitError: new ConflictException('Canvas version changed') });
    conflict.run.mockImplementation(async (_params, commit: CommitResult) => {
      await commit({ ...modelResult(), runIndex: 0, snapshotTakenAt: 0 }, 'batch-1');
      return modelResult();
    });
    await conflict.service.run(sessionId, userId);

    expect(conflict.durableEvents).toHaveLength(0);
    expect(conflict.storedGraphs).toHaveLength(0);
    expect(conflict.commitCompleted).not.toHaveBeenCalled();
    expect(conflict.emit).toHaveBeenLastCalledWith('meeting.diagram.event', {
      sessionId, event: 'meeting:structuring:failed', payload: { error: 'Meeting diagram could not be saved' },
    });
    expect(conflict.emit).not.toHaveBeenCalledWith('meeting.diagram.event', expect.objectContaining({ event: 'meeting:structured' }));
  });

  it('allows a failed finish to retry and does not duplicate a durable result with a failed Redis acknowledgement', async () => {
    const fixture = await setup({ commitError: new ConflictException('Database unavailable') });
    const persistClaim = async (_params: unknown, commit: CommitResult) => {
      await commit({ ...modelResult(), runIndex: 0, snapshotTakenAt: 0 }, 'final-batch');
      return true;
    };
    fixture.flushPendingOnEnd
      .mockImplementationOnce(persistClaim)
      .mockImplementationOnce(async (params, commit) => {
        await persistClaim(params, commit);
        throw new Error('Redis acknowledgement failed');
      })
      .mockImplementationOnce(persistClaim)
      .mockResolvedValue(false);

    await expect(fixture.service.finish(sessionId, userId)).rejects.toThrow('Database unavailable');
    expect(fixture.durableEvents).toHaveLength(0);
    expect(fixture.clearSession).not.toHaveBeenCalled();
    await expect(fixture.service.finish(sessionId, userId)).rejects.toThrow('Redis acknowledgement failed');
    expect(fixture.durableEvents).toHaveLength(1);
    expect(fixture.clearSession).not.toHaveBeenCalled();
    await expect(fixture.service.finish(sessionId, userId)).resolves.toBeUndefined();
    expect(fixture.durableEvents).toHaveLength(1);
    expect(fixture.storedGraphs).toHaveLength(1);
    expect(fixture.clearSession).toHaveBeenCalledTimes(1);
    const successes = fixture.emit.mock.calls.filter(([, data]) => data.event === 'meeting:structured');
    expect(successes).toHaveLength(1);
  });

  it('protects pending facts that were not in an already committed live batch', async () => {
    const fixture = await setup();
    const result = { ...modelResult(), runIndex: 0, snapshotTakenAt: 0 };
    fixture.run.mockImplementation(async (_params, commit: CommitResult) => {
      await commit(result, 'live-batch');
      return result;
    });
    fixture.flushPendingOnEnd
      .mockImplementationOnce(async (_params, commit: CommitResult) => {
        expect(await commit(result, 'live-batch', 'pending-a')).toBe(false);
        return true;
      })
      .mockImplementationOnce(async (_params, commit: CommitResult) => {
        expect(await commit(result, 'pending-a')).toBe(true);
        return false;
      });

    await fixture.service.run(sessionId, userId);
    await fixture.service.finish(sessionId, userId);

    expect(fixture.durableEvents).toHaveLength(2);
    expect(fixture.storedGraphs).toHaveLength(2);
  });
});
