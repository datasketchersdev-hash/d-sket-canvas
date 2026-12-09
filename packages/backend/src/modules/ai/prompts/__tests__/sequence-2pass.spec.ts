/**
 * Sequence 2-pass tests (#1184)
 */

import { PromptBuilderService } from '../prompt-builder.service';
import { DiagramType } from '../../providers/llm-provider.interface';

describe('PromptBuilderService — sequence 2-pass (#1184)', () => {
  let service: PromptBuilderService;

  beforeEach(() => {
    service = new PromptBuilderService();
  });

  describe('needsSequence2Pass', () => {
    it('returns true for short sequence prompt', () => {
      expect(service.needsSequence2Pass('로그인 구현해', DiagramType.SEQUENCE)).toBe(true);
    });

    it('returns true for short English prompt', () => {
      expect(service.needsSequence2Pass('login flow', DiagramType.SEQUENCE)).toBe(true);
    });

    it('returns false for non-sequence diagram', () => {
      expect(service.needsSequence2Pass('로그인', DiagramType.FLOWCHART)).toBe(false);
    });

    it('returns false for long prompt with actor keywords', () => {
      const long =
        'User sends login request to Auth Service which queries Database for credentials';
      expect(service.needsSequence2Pass(long, DiagramType.SEQUENCE)).toBe(false);
    });

    it('returns true for long prompt WITHOUT actor keywords', () => {
      const long =
        '로그인을 구현하는데 이메일 인증과 비밀번호 검증 후 토큰을 발급하는 전체 플로우를 보여줘';
      expect(service.needsSequence2Pass(long, DiagramType.SEQUENCE)).toBe(true);
    });

    it('detects Korean actor keywords (서버, 클라이언트)', () => {
      const prompt = '클라이언트가 서버에 요청을 보내고 데이터베이스에서 조회하는 플로우';
      expect(service.needsSequence2Pass(prompt, DiagramType.SEQUENCE)).toBe(false);
    });
  });

  describe('buildSequencePreAnalysis', () => {
    it('produces JSON-only instruction prompt', () => {
      const result = service.buildSequencePreAnalysis('로그인 구현해', 'ko' as any);
      expect(result).toContain('JSON');
      expect(result).toContain('actors');
      expect(result).toContain('messages');
      expect(result).toContain('Korean');
    });

    it('includes the user prompt', () => {
      const result = service.buildSequencePreAnalysis('payment flow');
      expect(result).toContain('payment flow');
    });
  });

  describe('buildSequenceFromAnalysis', () => {
    it('wraps analysis JSON in context for pass 2', () => {
      const analysis = JSON.stringify({
        actors: [
          { id: 'a1', name: 'User' },
          { id: 'a2', name: 'Server' },
        ],
        messages: [{ from: 'a1', to: 'a2', label: 'Request' }],
      });
      const result = service.buildSequenceFromAnalysis('로그인', analysis);
      expect(result).toContain('pre-analyzed structure');
      expect(result).toContain('User');
      expect(result).toContain('Server');
      expect(result).toContain('sequence-participant');
    });
  });
});
