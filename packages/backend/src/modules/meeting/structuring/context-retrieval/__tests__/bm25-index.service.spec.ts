/**
 * BM25IndexService Unit Tests (#1104)
 */

import { BM25IndexService } from '../bm25-index.service';
import { CanvasNode } from '../context-retrieval.interface';

describe('BM25IndexService', () => {
  let service: BM25IndexService;

  beforeEach(() => {
    service = new BM25IndexService();
  });

  // ============================================================================
  // tokenize
  // ============================================================================

  describe('tokenize', () => {
    it('should tokenize English text into lowercase tokens', () => {
      const tokens = service.tokenize('Login Flow Dashboard');
      expect(tokens).toContain('login');
      expect(tokens).toContain('flow');
      expect(tokens).toContain('dashboard');
    });

    it('should handle Korean text with bigrams', () => {
      const tokens = service.tokenize('로그인 플로우');
      expect(tokens.length).toBeGreaterThan(0);
    });

    it('should return empty array for empty/null input', () => {
      expect(service.tokenize('')).toEqual([]);
      expect(service.tokenize('   ')).toEqual([]);
    });
  });

  // ============================================================================
  // search
  // ============================================================================

  describe('search', () => {
    const nodes: CanvasNode[] = [
      { id: 'login', data: { label: '로그인 플로우', text: 'JWT 인증 처리' } },
      { id: 'db', data: { label: '데이터베이스', text: 'PostgreSQL' } },
      { id: 'api', data: { label: 'API 게이트웨이', text: '요청 처리' } },
      { id: 'auth', data: { label: '인증 시스템', text: '세션 관리' } },
    ];

    it('should return nodes ranked by BM25 relevance', () => {
      const hits = service.search(nodes, '로그인 플로우에서 JWT 처리');
      expect(hits.length).toBeGreaterThan(0);
      // 'login' node should score highest (matches label directly)
      expect(hits[0].nodeId).toBe('login');
    });

    it('should return empty array when query has no matching terms', () => {
      const hits = service.search(nodes, 'xyz totally unrelated zzz');
      expect(hits).toEqual([]);
    });

    it('should return empty array when nodes is empty', () => {
      expect(service.search([], '로그인')).toEqual([]);
    });

    it('should respect the limit parameter', () => {
      const hits = service.search(nodes, '시스템 처리 관리', 2);
      expect(hits.length).toBeLessThanOrEqual(2);
    });

    it('should match English keyword queries', () => {
      const enNodes: CanvasNode[] = [
        { id: 'n1', data: { label: 'Login Flow' } },
        { id: 'n2', data: { label: 'Database Schema' } },
        { id: 'n3', data: { label: 'API Gateway' } },
      ];
      const hits = service.search(enNodes, 'login flow authentication');
      expect(hits[0].nodeId).toBe('n1');
    });

    it('should only return nodes with score > 0', () => {
      const hits = service.search(nodes, '로그인');
      expect(hits.every(h => h.score > 0)).toBe(true);
    });

    it('should return scores in descending order', () => {
      const hits = service.search(nodes, '인증 로그인 JWT');
      for (let i = 1; i < hits.length; i++) {
        expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score);
      }
    });
  });
});
