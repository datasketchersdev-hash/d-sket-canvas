import type { MeetingAgenda } from '../../../entities/meeting-session.entity';

type Topic = MeetingAgenda['topics'][number];

export interface AgendaGroundingTurn {
  id: string;
  text: string;
  speakerId?: string | null;
  speakerName?: string | null;
}

type Evidence = { text: string; refs: string[] };
const sentenceEnd = /[.!?。！？…]+$|(?:했어요|합니다|입니다|했죠|했다)$/u;
const newSentence = /^(?:그리고|다음으로|이제|또 다른|별도로|separately\b|next\b)/iu;
const uncertain =
  /[?？]|(?:까요|인가요|할지|인지|여부|미정|가능성|예상|가정|조건|필요|확정 전|보류|권고|예정|않|아직|아니|(?:^|\s)안\s)|\b(?:whether|if|could|may|not|pending|proposed|tentative)\b/iu;
const processLabel =
  /절차|방안|프로세스|논의|검토|요청|가이드|\b(?:discussion|review|procedure|process|request)\b/iu;
const status = [
  { label: '확정', english: 'Confirmation', pattern: /확정|\bconfirmed\b|\bfinali[sz]ed\b/iu },
  { label: '승인', english: 'Approval', pattern: /승인|\bapproved\b/iu },
  { label: '합의', english: 'Agreement', pattern: /합의|\bagreed\b/iu },
  { label: '완료', english: 'Completion', pattern: /완료|\bcompleted\b/iu },
  { label: '결정', english: 'Decision', pattern: /결정|\bdecided\b/iu },
] as const;
const eventMarkers = [
  /교신|통신|\bcontact\b/iu,
  /분리|separat/iu,
  /발사|launch/iu,
  /인증|verif/iu,
  /출시|\breleased\b/iu,
  /취소|cancel/iu,
  /연기|postpon/iu,
];
const genericWords = new Set(
  '내용 대상 사항 안내 관련 논의 안건 검토 검증 확인 반영 여부 의견 제안 계획 방안 상태 관점 이번 당시 우선 각각 실제 모두 필요 가능 과정 성공 사실 최초 다만 기준 원인 결과'.split(
    ' ',
  ),
);

const compact = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const stem = (word: string) =>
  word
    .toLowerCase()
    .replace(
      /(?<=[가-힣]{2})(?:까지|에서|에게|에는|으로|부터|은|는|이|가|을|를|와|과|의|도|만|로)$/u,
      '',
    );
const containsTerm = (text: string, term: string) => compact(text).includes(compact(term));

function sentences(text: string): string[] {
  return text
    .trim()
    .replace(/\s+/gu, ' ')
    .split(/(?<=[.!?。！？…])\s+/u)
    .filter(Boolean);
}

/** Only join unfinished, adjacent chunks attributed to the same speaker. */
function citedEvidence(turns: readonly AgendaGroundingTurn[], refs: string[]): Evidence[] {
  const cited = new Set(refs);
  const evidence: Evidence[] = [];
  for (const [index, turn] of turns.entries()) {
    const parts = sentences(turn.text);
    if (cited.has(turn.id)) {
      for (const text of parts) evidence.push({ text, refs: [turn.id] });
    }
    const speaker = turn.speakerId || turn.speakerName;
    let tail = parts.at(-1);
    if (!speaker || !tail || sentenceEnd.test(tail)) continue;
    const joined = [turn.id];
    for (const next of turns.slice(index + 1, index + 3)) {
      if ((next.speakerId || next.speakerName) !== speaker || newSentence.test(next.text.trim()))
        break;
      const nextParts = sentences(next.text);
      if (!nextParts[0]) break;
      tail += ` ${nextParts[0]}`;
      joined.push(next.id);
      if (joined.some(id => cited.has(id))) evidence.push({ text: tail, refs: [...joined] });
      if (nextParts.length > 1 || sentenceEnd.test(tail)) break;
    }
  }
  return evidence;
}

function quantities(text: string): string[] {
  const multipliers: Record<string, number> = { 억: 1e8, 만: 1e4, 천: 1e3, 백: 1e2, 십: 10 };
  const hours = [
    '한',
    '두',
    '세',
    '네',
    '다섯',
    '여섯',
    '일곱',
    '여덟',
    '아홉',
    '열',
    '열한',
    '열두',
  ];
  const normalized = text
    .normalize('NFKC')
    .replace(
      /(?<![\p{L}\p{N}])(열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s*시(?=$|[^가-힣]|(?:에|로|를|쯤|부터|까지|가)(?![가-힣]))/gu,
      (_, hour: string) => `${hours.indexOf(hour) + 1}시`,
    );
  return Array.from(
    normalized.matchAll(
      /(?<!\d)(\d[\d,.]*(?:\s*[억만천백십]\s*(?:\d[\d,.]*)?){0,4})\s*(퍼센트|%|개월|시간|분기|달러|유로|[원시분초년월일회기명곳개장대배])/gu,
    ),
    ([, amount, unit]) => {
      const value = [...amount!.matchAll(/(\d[\d,.]*)\s*([억만천백십]?)/gu)].reduce(
        (sum, [, number, scale]) =>
          sum + Number(number!.replace(/,/g, '')) * (multipliers[scale ?? ''] ?? 1),
        0,
      );
      return `${value}${unit === '퍼센트' ? '%' : unit}`;
    },
  );
}

function joinedEntities(text: string): string[] {
  return [
    ...text.matchAll(
      /([\p{L}][\p{L}\p{N}-]+?)(?:와|과|랑|하고|\s+(?:및|and))\s+([\p{L}][\p{L}\p{N}-]+)/giu,
    ),
  ].flatMap(([, first, second]) => [stem(first ?? ''), stem(second ?? '')]);
}

function explicitActors(label: string, events: RegExp[]): string[] {
  if (
    !events.length ||
    uncertain.test(label) ||
    !/성공|완료|했|됐|되었|\bsucceeded\b/iu.test(label)
  )
    return [];
  const actionAt = Math.min(...events.map(event => label.search(event)));
  return [
    ...label.slice(0, actionAt).matchAll(/(?:^|\s)([가-힣]{2,}?)(?:은|는|이|가)(?=\s|$)/gu),
  ].map(([, actor]) => actor ?? '');
}

function checkClaim(label: string, evidence: Evidence[]) {
  const asserted =
    uncertain.test(label) || processLabel.test(label)
      ? undefined
      : status.find(item => item.pattern.test(label));
  const numbers = quantities(label);
  const events = eventMarkers.filter(pattern => pattern.test(label));
  const entities = [...joinedEntities(label), ...explicitActors(label, events)];
  const constrained =
    !!asserted || numbers.length > 0 || (events.length > 0 && entities.length > 0);
  if (!constrained) return { supported: true, asserted, match: undefined, events };

  // Bind values, subjects, and actions to one span. Finding each in separate cited spans is insufficient.
  const anchors = [...new Set((label.match(/[\p{L}][\p{L}\p{N}-]+/gu) ?? []).map(stem))].filter(
    word =>
      word.length >= 2 &&
      !genericWords.has(word) &&
      evidence.some(item => containsTerm(item.text, word)),
  );
  const match = evidence.find(
    item =>
      (!asserted || (asserted.pattern.test(item.text) && !uncertain.test(item.text))) &&
      numbers.every(number => quantities(item.text).includes(number)) &&
      events.every(pattern => pattern.test(item.text)) &&
      [...anchors, ...entities].every(term => containsTerm(item.text, term)),
  );
  return { supported: !!match, asserted, match, events };
}

function displayLabel(label: string): string {
  // A bare number followed by a separate quantity is not a reliable date or duration.
  return label.replace(/(?<![\p{L}\p{N}])\d{1,4}에\s+(?=\d[\d,.\s]*(?:만\s*)?원)/gu, '');
}

function completeQuantityLabel(label: string, evidence: Evidence[]): Evidence | undefined {
  const category = label.match(
    /(?:시각|시간|일정|비용|금액|요금|기간|수량|장수|수|구성|제안|내용|\btime|\bamount|\bcost|\bcount)(?:\s*(?:변경|조정))?\s*$/iu,
  );
  if (!category || label.length > 34 || quantities(label).length) return undefined;
  const subject = label.slice(0, category.index).trim();
  const anchors = (subject.match(/[\p{L}][\p{L}\p{N}-]+/gu) ?? [])
    .map(word => stem(word).replace(/(?:된|하는)$/u, ''))
    .filter(word => word.length > 1);
  if (!anchors.length) return undefined;
  const candidates = evidence.filter(
    item =>
      item.text.length <= 100 &&
      sentenceEnd.test(item.text) &&
      !uncertain.test(item.text) &&
      quantities(item.text).length &&
      anchors.filter(anchor => containsTerm(item.text, anchor)).length >=
        Math.min(anchors.length, 2),
  );
  const values = new Set(candidates.map(item => quantities(item.text).join(' ')));
  return values.size === 1 ? candidates[0] : undefined;
}

function completePlaceLabel(label: string, evidence: Evidence[]): Evidence | undefined {
  if (label.length > 34 || !/대여|관찰|설치|방문|수령|집결|\brental\b|\bvisit\b/iu.test(label))
    return undefined;
  const locations = /(?:[가-힣]{2,}에서|\bat\s+[A-Z][\p{L}-]+)(?=\s|$)/u;
  if (locations.test(label)) return undefined;
  const terms = (label.match(/[\p{L}][\p{L}\p{N}-]+/gu) ?? [])
    .map(stem)
    .filter(word => word.length > 2 && !genericWords.has(word));
  return evidence.find(
    item =>
      item.text.length <= 100 &&
      sentenceEnd.test(item.text) &&
      locations.test(item.text) &&
      !/[?？]/u.test(item.text) &&
      terms.some(term => containsTerm(item.text, term)),
  );
}

function referencedPrices(
  label: string,
  evidence: Evidence[],
  turns: readonly AgendaGroundingTurn[],
): Evidence[] {
  if (!/가격|요금|비용|금액|\bfare\b|\bprice\b/iu.test(label) || quantities(label).length)
    return [];
  const prices = new Map<string, Evidence>();
  for (const item of evidence) {
    const amounts = quantities(item.text).filter(quantity => quantity.endsWith('원'));
    if (!amounts.length || uncertain.test(item.text) || item.text.length > 100) continue;
    const value = amounts.join(' ');
    if (prices.has(value)) continue;
    const index = turns.findIndex(turn => turn.id === item.refs[0]);
    const speaker = turns[index]?.speakerId || turns[index]?.speakerName;
    const preceding = turns[index - 1];
    // A comparative price can inherit its stated option from the same speaker's immediately preceding turn.
    const option =
      speaker &&
      preceding &&
      (preceding.speakerId || preceding.speakerName) === speaker &&
      /더해서|추가|차이|\bextra\b/iu.test(item.text) &&
      /선택|골라|포함권|별도권|\boption\b/iu.test(preceding.text)
        ? preceding
        : undefined;
    const text = option ? `${option.text.trim()} ${item.text}` : item.text;
    prices.set(
      value,
      text.length <= 100 && option ? { text, refs: [option.id, ...item.refs] } : item,
    );
  }
  return [...prices.values()].slice(0, 3);
}

function completeOptionLabel(label: string, evidence: Evidence[]): Evidence | undefined {
  if (
    label.length > 34 ||
    !/(구분|범위|조건|적용|eligibility|options?)$/iu.test(label) ||
    /(?:골라|선택|이용 여부|\bchoose\b)/iu.test(label)
  )
    return undefined;
  const anchors = (label.match(/[\p{L}][\p{L}\p{N}-]+/gu) ?? [])
    .map(stem)
    .filter(term => term.length > 1 && !genericWords.has(term));
  const chosen = evidence.find(
    item =>
      item.text.length <= 100 &&
      !/[?？]/u.test(item.text) &&
      /(?:골라야|선택해야|\bmust choose\b|\bneed to select\b)/iu.test(item.text) &&
      anchors.some(anchor => containsTerm(item.text, anchor)),
  );
  return chosen ? { ...chosen, text: chosen.text.replace('골라야', '선택해야') } : undefined;
}

function commonPrerequisite(label: string, evidence: Evidence[]): Evidence | undefined {
  if (!/인증|자격 확인|\bverification\b/iu.test(label) || /공통|둘 다|모두|\bboth\b/iu.test(label))
    return undefined;
  return evidence.find(
    item =>
      /둘\s*다|모두|공통|\bboth\b/iu.test(item.text) &&
      /인증|자격 확인|\bverif/iu.test(item.text) &&
      /처음|먼저|부터|\bfirst\b|\bbefore\b/iu.test(item.text),
  );
}

function recoverEvent(events: RegExp[], evidence: Evidence[]): Evidence | undefined {
  if (!events.length) return undefined;
  return evidence.find(
    item =>
      item.text.length <= 100 &&
      sentenceEnd.test(item.text) &&
      !uncertain.test(item.text) &&
      events.every(pattern => pattern.test(item.text)),
  );
}

/**
 * Validate claims against the cited speech. Preserve neutral summaries and allow exact
 * speech as a fallback for an unsafe event paraphrase.
 */
export function groundLiveAgendaChanges<T extends Topic>(
  changes: T[],
  turns: readonly AgendaGroundingTurn[],
): T[] {
  return changes.flatMap(topic => {
    const rootEvidence = citedEvidence(turns, topic.refs);
    const root = checkClaim(topic.label, rootEvidence);
    const details = topic.details.flatMap(item => {
      const evidence = citedEvidence(turns, item.refs);
      const checked = checkClaim(item.label, evidence);
      if (checked.supported) {
        const specific =
          completeQuantityLabel(item.label, evidence) ??
          completePlaceLabel(item.label, evidence) ??
          completeOptionLabel(item.label, evidence);
        const shared = commonPrerequisite(item.label, evidence);
        const label = shared
          ? `${item.label}${/\p{Script=Hangul}/u.test(item.label) ? ' (공통 선행 조건)' : ' (required first for both)'}`
          : (specific?.text ?? item.label);
        const sourceRefs = specific?.refs ?? checked.match?.refs ?? item.refs;
        const source = {
          ...item,
          label: displayLabel(label),
          refs: [...new Set([...sourceRefs, ...(shared?.refs ?? [])])],
        };
        const priceDetails = referencedPrices(source.label, evidence, turns).map(item => ({
          label: displayLabel(item.text),
          refs: item.refs,
          relation: source.relation,
          direction: source.direction,
        }));
        return [source, ...priceDetails];
      }
      const fallback = !checked.asserted && recoverEvent(checked.events, evidence);
      return fallback ? [{ ...item, label: displayLabel(fallback.text), refs: fallback.refs }] : [];
    });
    const neutralAt = root.asserted ? topic.label.search(root.asserted.pattern) : -1;
    const subject = topic.label.slice(0, neutralAt).trimEnd();
    const fallbackLabel =
      root.asserted && neutralAt >= 0
        ? /\p{Script=Hangul}/u.test(topic.label)
          ? `${subject} ${root.asserted.label} 여부`.trim()
          : `${subject} ${root.asserted.english.toLowerCase()} status`.trim()
        : (recoverEvent(root.events, rootEvidence)?.text ?? details[0]?.label);
    const label = root.supported ? topic.label : fallbackLabel;
    if (!label) return [];
    const check =
      topic.check && checkClaim(topic.check.label, citedEvidence(turns, topic.check.refs)).supported
        ? topic.check
        : undefined;
    const insight = topic.insight;
    const hintEvidence = insight ? citedEvidence(turns, insight.refs) : [];
    const groundedInsight =
      insight &&
      [insight.implication, insight.rationale, insight.question].every(
        text => checkClaim(text, hintEvidence).supported,
      )
        ? insight
        : undefined;
    const grounded = { ...topic, label: displayLabel(label), details };
    if (!check) delete grounded.check;
    if (!groundedInsight) delete grounded.insight;
    return [grounded];
  });
}
