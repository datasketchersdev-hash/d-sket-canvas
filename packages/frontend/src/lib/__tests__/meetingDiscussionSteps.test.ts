import { expect, it } from 'vitest';
import { discussionSteps } from '../meetingDiscussionSteps';

function turn(text: string, startMs: number, speaker = '서연') {
  return { id: String(startMs), startMs, text, speakerId: speaker, speakerName: speaker };
}

it('shows the alternatives and the agreement in order while retaining the exact evidence', () => {
  const input = [turn('그러면 금요일 공개로 정하죠.', 9000), turn('공개는 화요일로 제안합니다.', 1000), turn('공개는 금요일이 좋겠습니다.', 5000, '민수')];
  const steps = discussionSteps(input);
  expect(steps.map(step => step.kind)).toEqual(['proposal','alternative','agreement']);
  expect(steps[2]).toMatchObject({ headline: '금요일 공개', sources: [input[0]] });
});

it('combines a broken clause only across nearby turns belonging to the same known speaker', () => {
  const start = turn('인터뷰 검수는', 0);
  const end = turn('미라가 맡습니다.', 4000);
  expect(discussionSteps([start, end])[0]).toMatchObject({ kind: 'action', sources: [start, end] });
  expect(discussionSteps([start, { ...end, speakerId: '미라' }])).toHaveLength(2);
  expect(discussionSteps([start, { ...end, startMs: 60000 }])).toHaveLength(2);
});

it('keeps each conditional outcome and leaves an unconfirmed hypothesis open', () => {
  const steps = discussionSteps([turn('8도 미만이면 입고합니다.', 0), turn('아직 확정하지 않았습니다.', 4000)]);
  expect(steps[0]).toMatchObject({ kind: 'condition', condition: '8도 미만이면', outcome: '입고' });
  expect(steps[1]?.kind).toBe('unresolved');
});
