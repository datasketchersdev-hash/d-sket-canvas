/**
 * NodeDto Validation Tests (BE-CANVAS-FILE-DTO-001)
 *
 * DTO 레벨 class-validator 검증 테스트
 * ValidationPipe 가 실제로 처리하는 방식과 동일하게 검증
 */

import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { NodeDto, NodeType } from '../dto/node.dto';

/**
 * Helper: plain object → NodeDto 변환 후 검증
 */
async function validateDto(plain: object): Promise<string[]> {
  const dto = plainToInstance(NodeDto, plain);
  const errors = await validate(dto);
  return errors.map(e => Object.values(e.constraints ?? {}).join(', '));
}

const baseNode = {
  id: 'node-1',
  type: NodeType.TEXT,
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  text: 'hello',
};

describe('NodeDto — file node validation (BE-CANVAS-FILE-DTO-001)', () => {
  describe('file 필드 optional 처리', () => {
    it('file 노드에서 file 필드 생략(undefined) → 통과', async () => {
      // 핵심 케이스: file 키 자체가 없는 경우
      const errors = await validateDto({ ...baseNode, id: 'f1', type: NodeType.FILE });
      expect(errors).toHaveLength(0);
    });

    it('file 노드에서 file: "" 빈 문자열 → 통과 (BE-CANVAS-PATCH-400)', async () => {
      const errors = await validateDto({ ...baseNode, id: 'f2', type: NodeType.FILE, file: '' });
      expect(errors).toHaveLength(0);
    });

    it('file 노드에서 file: "/path/to/file.md" → 통과', async () => {
      const errors = await validateDto({
        ...baseNode,
        id: 'f3',
        type: NodeType.FILE,
        file: '/path/to/file.md',
      });
      expect(errors).toHaveLength(0);
    });

    it('file 노드에서 file: 123 (숫자) → 실패', async () => {
      const errors = await validateDto({ ...baseNode, id: 'f4', type: NodeType.FILE, file: 123 });
      expect(errors.length).toBeGreaterThan(0);
    });

    it('text 노드에서 file 필드 생략 → 통과', async () => {
      const errors = await validateDto(baseNode);
      expect(errors).toHaveLength(0);
    });

    it('link 노드에서 url 필드 생략 → 통과 (link url optional 패턴)', async () => {
      const errors = await validateDto({ ...baseNode, id: 'l1', type: NodeType.LINK });
      expect(errors).toHaveLength(0);
    });
  });

  describe('필수 필드 검증', () => {
    it('id 없으면 실패', async () => {
      const errors = await validateDto({ ...baseNode, id: undefined });
      expect(errors.length).toBeGreaterThan(0);
    });

    it('width < 1 이면 실패', async () => {
      const errors = await validateDto({ ...baseNode, width: 0 });
      expect(errors.length).toBeGreaterThan(0);
    });

    it('type 유효하지 않으면 실패', async () => {
      const errors = await validateDto({ ...baseNode, type: 'invalid' });
      expect(errors.length).toBeGreaterThan(0);
    });

    it('type: rectangle → 유효 타입 목록 포함 에러 메시지 반환 (BE-NODE-TYPE-001)', async () => {
      const errors = await validateDto({ ...baseNode, type: 'rectangle' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]).toMatch(/Invalid node type: rectangle/);
      expect(errors[0]).toMatch(/Valid types:/);
      // 핵심 기본 타입들이 메시지에 포함되는지 확인
      expect(errors[0]).toContain('text');
      expect(errors[0]).toContain('sticky');
      expect(errors[0]).toContain('group');
    });
  });
});

// #1293: sequence-participant participantName/participantType DTO 검증
describe('NodeDto — sequence-participant participant fields (#1293)', () => {
  const baseParticipant = {
    id: 'seq-1',
    type: NodeType.SEQUENCE_PARTICIPANT,
    x: 0,
    y: 0,
    width: 160,
    height: 60,
  };

  it('participantName 없이 sequence-participant 노드 → 통과 (optional)', async () => {
    const errors = await validateDto(baseParticipant);
    expect(errors).toHaveLength(0);
  });

  it('participantName: "User" 문자열 → 통과', async () => {
    const errors = await validateDto({ ...baseParticipant, participantName: 'User' });
    expect(errors).toHaveLength(0);
  });

  it('participantType: "actor" 문자열 → 통과', async () => {
    const errors = await validateDto({
      ...baseParticipant,
      participantName: 'User',
      participantType: 'actor',
    });
    expect(errors).toHaveLength(0);
  });

  it('participantName: 123 (숫자) → 실패', async () => {
    const errors = await validateDto({ ...baseParticipant, participantName: 123 });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('participantType: 456 (숫자) → 실패', async () => {
    const errors = await validateDto({ ...baseParticipant, participantType: 456 });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('participantName + participantType 모두 제공 → 통과', async () => {
    const errors = await validateDto({
      ...baseParticipant,
      participantName: 'Auth Service',
      participantType: 'system',
    });
    expect(errors).toHaveLength(0);
  });
});
