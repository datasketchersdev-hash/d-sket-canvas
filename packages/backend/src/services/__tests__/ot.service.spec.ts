import { Operation } from '../../gateways/dto';
import { ConflictType, OTService } from '../ot.service';

describe('OTService', () => {
  const service = new OTService();
  const incoming: Operation = {
    id: 'b', type: 'node:update', target: 'node1', timestamp: 2,
    data: { text: 'new', color: 'blue' },
  };
  const existing: Operation = {
    ...incoming, id: 'a', timestamp: 1, data: { text: 'old', width: 100 },
  };

  it('keeps independent edits and takes the later value for overlapping fields', () => {
    expect(service.transform(incoming, [existing])).toMatchObject({
      discarded: false, transformed: true,
      operation: { data: { text: 'new', color: 'blue', width: 100 } },
    });
    expect(service.transform(existing, [incoming]).operation.data).toEqual({
      text: 'new', color: 'blue', width: 100,
    });
  });

  it('leaves operations on separate targets or distinct fields unchanged', () => {
    const unrelated = [{ ...existing, target: 'node2' }, { ...existing, data: { width: 100 } }];
    expect(service.transform(incoming, unrelated)).toMatchObject({
      operation: incoming, transformed: false, discarded: false,
    });
  });

  it('discards a stale update after deletion; repeated deletion is idempotent', () => {
    const deletion: Operation = { ...existing, type: 'node:delete' };
    expect(service.transform(incoming, [deletion]).discarded).toBe(true);
    expect(service.transform(deletion, [incoming]).discarded).toBe(false);
    expect(service.detectConflict(deletion, { ...deletion, id: 'other' }).hasConflict).toBe(false);
  });

  it('discards an edge that references a deleted node', () => {
    const edge: Operation = {
      ...incoming, type: 'edge:create', target: 'edge1', data: { fromNode: 'node1', toNode: 'node2' },
    };
    expect(service.transform(edge, [{ ...existing, type: 'node:delete' }]).discarded).toBe(true);
  });

  it('recognizes simultaneous moves of the same node', () => {
    expect(service.detectConflict({ ...incoming, type: 'node:move' }, { ...existing, type: 'node:move' }).type)
      .toBe(ConflictType.POSITION);
  });

  it('breaks simultaneous creates on the same target by operation ID', () => {
    const left: Operation = { ...existing, type: 'node:create' };
    const right: Operation = { ...left, id: 'b' };
    expect(service.transform(right, [left]).discarded).toBe(true);
    expect(service.transform(left, [right]).discarded).toBe(false);
  });
});
