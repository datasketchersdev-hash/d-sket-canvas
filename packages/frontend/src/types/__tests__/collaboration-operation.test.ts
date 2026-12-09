/**
 * Operation discriminated union Tests — EPIC #1316 D
 *
 * 검증:
 * 1. isOperationOfType — type 매칭/불일치
 * 2. narrowOperation — type별 data narrowing (컴파일 검증 + 런타임 통과)
 * 3. node:delete → data === null
 * 4. node:move → data.x/y 접근 가능
 */

import { describe, it, expect } from 'vitest';
import {
  isOperationOfType,
  narrowOperation,
  type Operation,
} from '../collaboration';

function makeOp<T extends Operation['type']>(
  type: T,
  data: unknown,
): Operation {
  return {
    id: 'op-1',
    type,
    target: 'tgt-1',
    data,
    userId: 'u-1',
    timestamp: Date.now(),
    version: 1,
  };
}

describe('isOperationOfType', () => {
  it('일치 → true', () => {
    const op = makeOp('node:move', { x: 1, y: 2 });
    expect(isOperationOfType(op, 'node:move')).toBe(true);
  });

  it('불일치 → false', () => {
    const op = makeOp('node:create', { id: 'n1' });
    expect(isOperationOfType(op, 'node:delete')).toBe(false);
  });

  it('narrowing — true 분기 안에서 data 타입이 좁아짐', () => {
    const op = makeOp('node:move', { x: 3, y: 4 });
    if (isOperationOfType(op, 'node:move')) {
      // op.data: PositionPayload — x/y 직접 접근
      expect(op.data.x).toBe(3);
      expect(op.data.y).toBe(4);
    } else {
      throw new Error('expected narrow to pass');
    }
  });
});

describe('narrowOperation', () => {
  it('node:create → data는 NodePayload로 narrow', () => {
    const op = narrowOperation(makeOp('node:create', { id: 'n1', x: 10, y: 20 }));
    if (op.type === 'node:create') {
      expect(op.data.id).toBe('n1');
      expect(op.data.x).toBe(10);
    } else {
      throw new Error('type mismatch');
    }
  });

  it('node:delete → data는 null', () => {
    const op = narrowOperation(makeOp('node:delete', null));
    if (op.type === 'node:delete') {
      // 컴파일 검증: op.data: null
      expect(op.data).toBeNull();
    } else {
      throw new Error('type mismatch');
    }
  });

  it('canvas:update → data.name 접근 가능', () => {
    const op = narrowOperation(
      makeOp('canvas:update', { name: '새 캔버스', description: 'desc' }),
    );
    if (op.type === 'canvas:update') {
      expect(op.data.name).toBe('새 캔버스');
      expect(op.data.description).toBe('desc');
    } else {
      throw new Error('type mismatch');
    }
  });
});
