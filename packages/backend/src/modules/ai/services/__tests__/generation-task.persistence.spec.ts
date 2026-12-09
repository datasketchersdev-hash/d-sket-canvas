import { ConflictException, ForbiddenException } from '@nestjs/common';
import { GenerationTaskService, GenerationTask } from '../generation-task.service';
import { GenerationTaskStatus } from '../../dto/generate-response.dto';
import { DiagramType } from '../../providers/llm-provider.interface';
import { CanvasNode, CanvasEdge } from '../../../../entities/canvas.entity';

describe('Generated canvas persistence', () => {
  const node = (id: string, text = id): CanvasNode => ({
    id,
    type: 'text',
    text,
    x: 0,
    y: 0,
    width: 120,
    height: 60,
  });
  const edge: CanvasEdge = { id: 'e1', fromNode: 'n1', toNode: 'n2' };
  let task: GenerationTask;
  let canvas: { nodes: CanvasNode[]; edges: CanvasEdge[]; version: number };
  let service: GenerationTaskService;
  let update: jest.Mock;
  let set: jest.Mock;

  beforeEach(() => {
    task = {
      taskId: 'task-1',
      userId: 'owner',
      status: GenerationTaskStatus.PROCESSING,
      request: { prompt: 'Synthetic workplace case', diagramType: DiagramType.FLOWCHART },
      creditsUsed: 0,
      estimatedCredits: 5,
      createdAt: new Date(),
    };
    canvas = { nodes: [node('existing')], edges: [], version: 3 };
    update = jest.fn().mockImplementation(async (_id, _user, dto, version) => {
      expect(version).toBe(canvas.version);
      canvas = { ...dto, version: canvas.version + 1 };
      return canvas;
    });
    set = jest.fn().mockImplementation(async (_key, raw) => {
      task = JSON.parse(raw) as GenerationTask;
      return 'OK';
    });
    const redis = {
      get: jest.fn(async () => JSON.stringify(task)),
      set,
      publish: jest.fn(async () => 1),
    };
    const args = [
      { getClient: () => redis },
      {},
      {},
      {},
      {},
      {},
      { findOne: jest.fn(async () => canvas), update },
    ] as unknown as ConstructorParameters<typeof GenerationTaskService>;
    service = new GenerationTaskService(...args);
  });

  it('persists before completion and returns the exact saved IDs and positions', async () => {
    const result = await service.completeTaskWithResults(
      'task-1',
      [node('n1'), node('n2')],
      [edge],
      5,
      'canvas-1',
    );
    expect(canvas.nodes).toHaveLength(3);
    expect(result.generatedNodes).toEqual(canvas.nodes.slice(1));
    expect(result.generatedEdges).toEqual(canvas.edges);
    expect(canvas.edges[0]!.fromNode).toBe(canvas.nodes[1]!.id);
    expect(canvas.nodes[1]!.x).toBeGreaterThanOrEqual(200);
    expect(update).toHaveBeenCalledWith('canvas-1', 'owner', expect.any(Object), 3);
    expect(result.status).toBe(GenerationTaskStatus.COMPLETED);
  });

  it('does not publish a successful completion when storage or permission fails', async () => {
    update.mockRejectedValueOnce(new ForbiddenException());
    await expect(
      service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(set).not.toHaveBeenCalled();
  });

  it('rejects dangling and duplicate graph IDs before changing the canvas', async () => {
    await expect(
      service.completeTaskWithResults('task-1', [node('n1')], [edge], 5, 'canvas-1'),
    ).rejects.toThrow();
    await expect(
      service.completeTaskWithResults('task-1', [node('n1'), node('n1')], [], 5, 'canvas-1'),
    ).rejects.toThrow();
    expect(update).not.toHaveBeenCalled();
  });

  it('retries a version conflict against the latest graph without dropping another edit', async () => {
    update.mockImplementationOnce(async () => {
      canvas = { ...canvas, nodes: [...canvas.nodes, node('concurrent')], version: 4 };
      throw new ConflictException();
    });
    await service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1');
    expect(canvas.nodes.map(n => n.id)).toEqual([
      'existing',
      'concurrent',
      'ai-persisted-task-1-n1',
    ]);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('does not insert results twice on repeated completion', async () => {
    await service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1');
    await service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1');
    expect(update).toHaveBeenCalledTimes(1);
    expect(canvas.nodes).toHaveLength(2);
  });

  it('recovers after a Redis completion write fails without duplicating or overwriting a user edit', async () => {
    set.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(
      service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1'),
    ).rejects.toThrow('Redis unavailable');
    canvas.nodes[1]!.text = 'User corrected this label';
    await service.completeTaskWithResults('task-1', [node('n1')], [], 5, 'canvas-1');
    expect(canvas.nodes).toHaveLength(2);
    expect(canvas.nodes[1]!.text).toBe('User corrected this label');
  });
});
