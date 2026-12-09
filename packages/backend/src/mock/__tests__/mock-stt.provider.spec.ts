import { MockSTTProvider } from '../mock-stt.provider';

describe('MockSTTProvider', () => {
  let provider: MockSTTProvider;

  beforeEach(() => {
    provider = new MockSTTProvider();
  });

  it('name is "mock-stt"', () => {
    expect(provider.name).toBe('mock-stt');
  });

  it('isAvailable() always returns true', async () => {
    expect(await provider.isAvailable()).toBe(true);
  });

  it('returns fallback when no fixture id set', async () => {
    const result = await provider.transcribe(Buffer.from('dummy'));
    expect(result.text).toContain('fallback');
    expect(result.segments).toHaveLength(1);
  });

  it('returns fallback with requested language', async () => {
    const result = await provider.transcribe(Buffer.from('dummy'), 'ja');
    expect(result.language).toBe('ja');
  });

  it('replays fixture transcript', async () => {
    provider.setFixtureId('meeting-1on1-001');
    expect(provider.getFixtureId()).toBe('meeting-1on1-001');

    const result = await provider.transcribe(Buffer.from('dummy'));
    expect(result.language).toBe('ko');
    expect(result.segments.length).toBeGreaterThan(5);
    expect(result.duration).toBe(45.0);
    expect(result.diarization?.speakerCount).toBe(2);
    expect(result.text).toContain('업무 리뷰');
  });

  it('overrides language when specified', async () => {
    provider.setFixtureId('meeting-1on1-001');
    const result = await provider.transcribe(Buffer.from('dummy'), 'en');
    expect(result.language).toBe('en');
  });

  it('returns fallback for non-existent fixture', async () => {
    provider.setFixtureId('non-existent-fixture');
    const result = await provider.transcribe(Buffer.from('dummy'));
    expect(result.text).toContain('fallback');
  });

  it('replays all 5 seed fixtures', async () => {
    const fixtures = [
      'meeting-1on1-001',
      'meeting-retro-001',
      'meeting-planning-001',
      'meeting-debug-001',
      'meeting-sales-001',
    ];

    for (const id of fixtures) {
      provider.setFixtureId(id);
      const result = await provider.transcribe(Buffer.from('dummy'));
      expect(result.segments.length).toBeGreaterThan(0);
      expect(result.duration).toBeGreaterThan(0);
      expect(result.text.length).toBeGreaterThan(0);
    }
  });
});
