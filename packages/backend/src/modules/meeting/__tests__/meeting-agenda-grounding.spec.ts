import { groundLiveAgendaChanges } from '../structuring/meeting-agenda-grounding';

const detail = (label: string, refs: string[]) => ({
  label,
  refs,
  relation: '논의 내용',
  direction: 'out' as const,
});

it('does not turn consecutive speakers’ separation and first contact into a fact about both satellites', () => {
  const turns = [
    { id: 'a1', speakerId: 'a', text: '주위성과 큐브위성 12기가 목표 궤도에서' },
    { id: 'a2', speakerId: 'a', text: '다 분리됐어요.' },
    { id: 'b1', speakerId: 'b', text: '주위성은 1시 55분쯤 남극 세종기지와 첫 교신도' },
    { id: 'b2', speakerId: 'b', text: '했어요.' },
  ];
  const output = groundLiveAgendaChanges(
    [
      {
        label: '주위성과 큐브위성의 교신 성공',
        refs: ['a1', 'a2', 'b1', 'b2'],
        routing: 'continuation',
        details: [
          detail('주위성과 큐브위성 12기의 첫 교신 성공', ['a1', 'a2', 'b1', 'b2']),
          detail('주위성과 큐브위성 12기 분리', ['a1', 'a2']),
          detail('큐브위성이 첫 교신 성공', ['b1', 'b2']),
        ],
      },
    ],
    turns,
  );
  expect(output[0]?.label).not.toMatch(/큐브위성.*교신/);
  expect(output[0]?.routing).toBe('continuation');
  expect(output[0]?.details.map(item => item.label).join(' ')).not.toMatch(/큐브위성이 첫 교신/);
  expect(output[0]?.details).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        label: expect.stringMatching(/주위성은.*첫 교신/),
        refs: ['b1', 'b2'],
      }),
      expect.objectContaining({ label: '주위성과 큐브위성 12기 분리', refs: ['a1', 'a2'] }),
    ]),
  );
});

it('keeps the price without presenting a broken date or duration fragment as a fact', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '대중교통 요금',
        refs: ['base'],
        details: [detail('대중교통만 타면 31에 55,000원이에요', ['base'])],
      },
    ],
    [{ id: 'base', text: '대중교통만 타면 31에 55,000원이에요.' }],
  );
  expect(output[0]?.details[0]?.label).toBe('대중교통만 타면 55,000원이에요');
});

it('fills a category-only duration or composition from an unambiguous cited utterance', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '전시 기획',
        refs: ['plan', 'scene'],
        details: [detail('시안 제안', ['plan', 'scene'])],
      },
    ],
    [
      { id: 'plan', speakerId: 'a', text: '첫 시안은 카드 3장으로 만들지요.' },
      { id: 'scene', speakerId: 'b', text: '관람객은 2시에 들어옵니다.' },
    ],
  );
  expect(output[0]?.details[0]).toMatchObject({
    label: '첫 시안은 카드 3장으로 만들지요.',
    refs: ['plan'],
  });
});

it('recovers an uncited adjacent fragment only when it completes the same speaker’s sentence', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '발사 결과',
        refs: ['begin', 'end', 'unrelated'],
        details: [detail('교신 시간', ['begin'])],
      },
    ],
    [
      { id: 'begin', speakerId: 'a', text: '주위성은 1시 55분쯤 첫 교신도' },
      { id: 'end', speakerId: 'a', text: '했어요.' },
      { id: 'unrelated', speakerId: 'a', text: '그리고 큐브위성은 따로 점검할게요.' },
    ],
  );
  expect(output[0]?.details[0]).toMatchObject({
    label: '주위성은 1시 55분쯤 첫 교신도 했어요.',
    refs: ['begin', 'end'],
  });
});

it('retains the stated location in a short method label', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '철새 관찰',
        refs: ['begin', 'end'],
        details: [detail('망원경 대여 방안', ['begin'])],
      },
    ],
    [
      {
        id: 'begin',
        speakerId: 'a',
        text: '갯벌로 들어가지 않고 전망대에서 망원경을 빌려보는 방법',
      },
      { id: 'end', speakerId: 'a', text: '이 좋겠어요.' },
    ],
  );
  expect(output[0]?.details[0]).toMatchObject({
    label: expect.stringContaining('전망대에서 망원경'),
    refs: ['begin', 'end'],
  });
});

it('preserves a stated time update even when the model only names the category', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '수업 일정',
        refs: ['change'],
        details: [detail('가마 검사로 인한 수업 시간 변경', ['change'])],
      },
    ],
    [
      {
        id: 'change',
        text: '아까 수업 일정으로 돌아가서, 가마 검사가 있으니 토요일 오후 두 시로 시간을 바꿀게요.',
      },
    ],
  );
  expect(output[0]?.details[0]?.label).toContain('오후 두 시로');
});

it('retains a price or a selection rule when each arrives in its own live update', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '교통권 이용 안내',
        refs: ['base', 'option'],
        details: [
          detail('대중교통 이용 시 할인 금액', ['base']),
          detail('한강버스 할인 적용 범위', ['option']),
        ],
      },
    ],
    [
      { id: 'base', speakerId: 'a', text: '대중교통만 타면 31에 55,000원이에요.' },
      { id: 'option', speakerId: 'b', text: '한강버스까지 탈 사람은 포함권을 골라야 해요.' },
    ],
  );
  expect(output[0]?.details).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: '대중교통만 타면 55,000원이에요.', refs: ['base'] }),
      expect.objectContaining({
        label: '한강버스까지 탈 사람은 포함권을 선택해야 해요.',
        refs: ['option'],
      }),
    ]),
  );
});

it('keeps independent prices and states a shared prerequisite only when it appears in the source', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '교통권 이용 안내',
        refs: ['base', 'option', 'extended', 'shared'],
        details: [
          detail('이용 여부에 따른 요금 구분', ['base', 'option', 'extended']),
          detail('청소년 자격 인증 절차', ['shared']),
        ],
      },
    ],
    [
      { id: 'base', speakerId: 'a', text: '대중교통만 타면 31에 55,000원이에요.' },
      { id: 'option', speakerId: 'b', text: '한강버스까지 탈 사람은 포함권을 골라야 해요.' },
      { id: 'extended', speakerId: 'b', text: '청소년 요금은 5천원 더해서 6만원' },
      {
        id: 'shared',
        speakerId: 'a',
        text: '두 요금으로 나누고 둘 다 처음에 자격 인증을 안내하죠.',
      },
    ],
  );
  expect(output[0]?.details).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: '대중교통만 타면 55,000원이에요.', refs: ['base'] }),
      expect.objectContaining({
        label: expect.stringMatching(/한강버스.*6만원/),
        refs: ['option', 'extended'],
      }),
      expect.objectContaining({
        label: '청소년 자격 인증 절차 (공통 선행 조건)',
        refs: ['shared'],
      }),
    ]),
  );
});

it('uses neutral wording for a confirmation question and keeps the actual correction', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '세계유산 확정 안건',
        refs: ['question', 'correction'],
        details: [
          detail('세계유산으로 확정된 내용 반영', ['question', 'correction']),
          detail('확대 등재는 아직 권고 단계', ['correction']),
        ],
      },
    ],
    [
      { id: 'question', speakerId: 'a', text: '세계유산으로 확정됐다고 쓰면 될까요?' },
      { id: 'correction', speakerId: 'b', text: '아직 확대 등재 권고 단계예요.' },
    ],
  );
  expect(output[0]?.label).toContain('확정 여부');
  expect(output[0]?.details.map(item => item.label)).toEqual(['확대 등재는 아직 권고 단계']);
});

it('matches equivalent Korean amounts and refuses to swap two independently stated prices', () => {
  const output = groundLiveAgendaChanges(
    [
      {
        label: '교통권 이용 안내',
        refs: ['base', 'add-on'],
        details: [
          detail('한강버스 포함권은 55,000원', ['base', 'add-on']),
          detail('기본권은 5만 5천 원', ['base']),
          detail('한강버스 포함권은 60,000원', ['add-on']),
        ],
      },
    ],
    [
      { id: 'base', speakerId: 'a', text: '기본권은 55,000원이에요.' },
      { id: 'add-on', speakerId: 'b', text: '한강버스 포함권은 6만 원이에요.' },
    ],
  );
  expect(output[0]?.details.map(item => item.label)).toEqual([
    '기본권은 5만 5천 원',
    '한강버스 포함권은 60,000원',
  ]);
});
