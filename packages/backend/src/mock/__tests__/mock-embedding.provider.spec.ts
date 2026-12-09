import { MockEmbeddingProvider } from '../../modules/meeting/structuring/embedding/mock-embedding.provider';

describe('MockEmbeddingProvider', () => {
  let provider: MockEmbeddingProvider;

  beforeEach(() => {
    provider = new MockEmbeddingProvider();
  });

  it('isAvailable() returns true', () => {
    expect(provider.isAvailable()).toBe(true);
  });

  it('getDimensions() returns 128', () => {
    expect(provider.getDimensions()).toBe(128);
  });

  it('getModelName() returns mock identifier', () => {
    expect(provider.getModelName()).toBe('mock-bigram-128d');
  });

  it('embed() returns 128-dimensional vector', async () => {
    const vec = await provider.embed('hello world');
    expect(vec).toHaveLength(128);
  });

  it('embed() is deterministic — same input → same output', async () => {
    const a = await provider.embed('test input');
    const b = await provider.embed('test input');
    expect(a).toEqual(b);
  });

  it('embed() returns L2-normalized vector', async () => {
    const vec = await provider.embed('some text');
    const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1.0, 5);
  });

  it('similar texts produce higher cosine similarity', async () => {
    const a = await provider.embed('회의록 자동 생성');
    const b = await provider.embed('회의록 자동 작성');
    const c = await provider.embed('데이터베이스 인덱스 최적화');

    const cosSim = (x: number[], y): number[] => x.reduce((s, xi, i) => s + xi * y[i], 0);

    const simAB = cosSim(a, b);
    const simAC = cosSim(a, c);

    // "회의록 자동 생성" is more similar to "회의록 자동 작성" than to "데이터베이스 인덱스 최적화"
    expect(simAB).toBeGreaterThan(simAC);
  });

  it('embedBatch() processes multiple texts', async () => {
    const results = await provider.embedBatch(['hello', 'world', 'test']);
    expect(results).toHaveLength(3);
    results.forEach(vec => expect(vec).toHaveLength(128));
  });

  it('embed() returns zero vector for empty string', async () => {
    const vec = await provider.embed('');
    expect(vec).toHaveLength(128);
    // empty string → all zeros (no bigrams)
    expect(vec.every(x => x === 0)).toBe(true);
  });
});
