/**
 * PronounFallbackService Unit Tests (#1104)
 */

import { PronounFallbackService } from '../pronoun-fallback.service';

describe('PronounFallbackService', () => {
  let service: PronounFallbackService;

  beforeEach(() => {
    service = new PronounFallbackService();
  });

  describe('detect — Korean', () => {
    it('should detect 그거', () => {
      const result = service.detect('그거 어떻게 할까요?');
      expect(result.detected).toBe(true);
      expect(result.language).toBe('ko');
    });

    it('should detect 아까', () => {
      const result = service.detect('아까 말한 노드 수정해야 해요');
      expect(result.detected).toBe(true);
      expect(result.language).toBe('ko');
    });

    it('should detect 이 부분', () => {
      const result = service.detect('이 부분 좀 더 자세히 설명해주세요');
      expect(result.detected).toBe(true);
    });

    it('should detect 이거', () => {
      const result = service.detect('이거 맞는지 확인해봐요');
      expect(result.detected).toBe(true);
    });
  });

  describe('detect — Japanese', () => {
    it('should detect あれ', () => {
      const result = service.detect('あれどうする？');
      expect(result.detected).toBe(true);
      expect(result.language).toBe('ja');
    });

    it('should detect さっき', () => {
      const result = service.detect('さっき言ったノードを修正しよう');
      expect(result.detected).toBe(true);
    });
  });

  describe('detect — Chinese', () => {
    it('should detect 那个', () => {
      const result = service.detect('那个节点怎么处理？');
      expect(result.detected).toBe(true);
      expect(result.language).toBe('zh');
    });

    it('should detect 刚才', () => {
      const result = service.detect('刚才说的那个功能');
      expect(result.detected).toBe(true);
    });
  });

  describe('detect — English', () => {
    it('should detect "that"', () => {
      const result = service.detect('Let us revisit that decision from earlier');
      expect(result.detected).toBe(true);
    });

    it('should detect "this one"', () => {
      const result = service.detect('I mean this one right here');
      expect(result.detected).toBe(true);
    });
  });

  describe('detect — no pronoun', () => {
    it('should return detected=false when no pronoun present', () => {
      const result = service.detect('JWT 토큰 처리 로직을 추가합니다');
      expect(result.detected).toBe(false);
    });

    it('should return detected=false for empty string', () => {
      const result = service.detect('');
      expect(result.detected).toBe(false);
    });

    it('should return language=unknown for empty string', () => {
      const result = service.detect('');
      expect(result.language).toBe('unknown');
    });
  });

  describe('matches deduplication', () => {
    it('should not duplicate matches', () => {
      const result = service.detect('그거 그거 그거');
      expect(result.detected).toBe(true);
      const unique = new Set(result.matches);
      expect(unique.size).toBe(result.matches.length);
    });
  });
});
