/**
 * MockSTTProvider (#1276)
 *
 * USE_MOCK_STT=true 환경에서 실제 STT 서버 없이 fixture transcript를 replay.
 * fixture id로 미리 정의된 transcript JSON을 반환하며,
 * audioBuffer 없이도 테스트 파이프라인을 구동할 수 있다.
 *
 * fixture 탐색 순서:
 *   1. fixtures/transcripts/{fixtureId}/transcript.json (모노레포 루트)
 *   2. 기본 fallback transcript (짧은 더미)
 */

import { Injectable, Logger } from '@nestjs/common';
import { STTProvider, STTResult } from '../common/stt/interfaces/stt-provider.interface';
import * as fs from 'fs';
import * as path from 'path';

/** fixture transcript.json 스키마 */
interface FixtureTranscript {
  language?: string;
  duration?: number;
  segments: Array<{
    start: number;
    end: number;
    text: string;
    confidence?: number;
    speakerTag?: number;
  }>;
  diarization?: {
    speakerCount: number;
    speakerNames?: Record<number, string>;
  };
}

const FALLBACK_RESULT: STTResult = {
  text: '[mock] No fixture loaded — fallback transcript.',
  segments: [
    { start: 0, end: 2, text: '[mock] No fixture loaded — fallback transcript.', confidence: 1.0 },
  ],
  language: 'en',
  duration: 2,
};

@Injectable()
export class MockSTTProvider implements STTProvider {
  readonly name = 'mock-stt';
  private readonly logger = new Logger(MockSTTProvider.name);
  private readonly fixturesRoot: string;
  private fixtureId: string | null = null;

  constructor() {
    // 모노레포 루트의 fixtures/transcripts/ 를 찾는다
    this.fixturesRoot = path.resolve(
      __dirname,
      '..', // src
      '..', // backend
      '..', // packages
      '..', // monorepo root
      'fixtures',
      'transcripts',
    );
  }

  /**
   * 다음 transcribe() 호출에서 사용할 fixture id를 설정한다.
   * MeetingController나 테스트에서 호출.
   */
  setFixtureId(id: string): void {
    this.fixtureId = id;
    this.logger.log(`[mock-stt] fixture set: ${id}`);
  }

  getFixtureId(): string | null {
    return this.fixtureId;
  }

  async transcribe(_audioBuffer: Buffer, language?: string): Promise<STTResult> {
    if (!this.fixtureId) {
      this.logger.warn('[mock-stt] No fixture id set — returning fallback');
      return { ...FALLBACK_RESULT, language: language ?? FALLBACK_RESULT.language };
    }

    const transcriptPath = path.join(this.fixturesRoot, this.fixtureId, 'transcript.json');

    if (!fs.existsSync(transcriptPath)) {
      this.logger.warn(`[mock-stt] Fixture not found: ${transcriptPath} — returning fallback`);
      return { ...FALLBACK_RESULT, language: language ?? FALLBACK_RESULT.language };
    }

    try {
      const raw = fs.readFileSync(transcriptPath, 'utf-8');
      const fixture: FixtureTranscript = JSON.parse(raw);

      const segments = fixture.segments.map(s => ({
        start: s.start,
        end: s.end,
        text: s.text,
        confidence: s.confidence ?? 0.95,
        ...(s.speakerTag === undefined ? {} : { speakerTag: s.speakerTag }),
      }));

      const result: STTResult = {
        text: segments.map(s => s.text).join(' '),
        segments,
        language: language ?? fixture.language ?? 'ko',
        duration: fixture.duration ?? segments.at(-1)?.end ?? 0,
        diarization: fixture.diarization,
      };

      this.logger.log(
        `[mock-stt] Replayed fixture "${this.fixtureId}": ${segments.length} segments, ${result.duration}s`,
      );

      return result;
    } catch (err) {
      this.logger.error(`[mock-stt] Failed to parse fixture: ${err}`);
      return { ...FALLBACK_RESULT, language: language ?? FALLBACK_RESULT.language };
    }
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }
}
