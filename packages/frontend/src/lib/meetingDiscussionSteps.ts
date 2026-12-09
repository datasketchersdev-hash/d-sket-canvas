import type { CanvasNodeData } from '@/types/canvas';

type Turn = NonNullable<CanvasNodeData['speakerTurns']>[number];
export type StepKind = 'question' | 'proposal' | 'alternative' | 'hypothesis' | 'observation' | 'hold'
  | 'correction' | 'agreement' | 'decision' | 'action' | 'condition' | 'unresolved' | 'comment';

function conditionParts(text: string): [string, string] | undefined {
  const ko = text.match(/^(.{1,100}?(?:이면|으면|하면|되면|다면|일 경우|한 경우|일 때))[,，]?\s+(.+)$/u);
  const en = text.match(/^(if .{1,100}?),\s*(.+)$/i);
  const match = ko ?? en;
  return match ? [match[1]!, match[2]!] : undefined;
}

function kindOf(text: string, proposed: boolean): StepKind {
  if (/^(정정|바로잡|訂正|correction\b)|(?:기한|일정|수량)을? .+로 정정/i.test(text)) return 'correction';
  if (conditionParts(text)) return 'condition';
  if (/[?？]$|(?:까요|나요|습니까)[.。]?$/.test(text)) return 'question';
  if (/보류|on hold|保留/i.test(text)) return 'hold';
  if (/미정|미확인|아직.{0,30}(?:않|없|모르)|(?:확정|확인|결정).{0,6}(?:않|없)|not (?:yet )?(?:confirmed|decided)|未定/i.test(text)) return 'unresolved';
  if (/가설|가능성|추정|의심|might be|could be|可能性/i.test(text)) return 'hypothesis';
  if (/합의했|합의합니다|we agreed|合意しました/i.test(text) || (proposed && /^(?:그러면|그럼|그렇게).+정하죠/u.test(text))) return 'agreement';
  if (/결정했|확정했|확정합니다|하기로 했|로 정하죠|로 정했|we decided|決定しました/i.test(text)) return 'decision';
  if (/대안|다른 방법|그 대신|alternatively|instead|代案/i.test(text)) return 'alternative';
  if (/제안|좋겠습니다|해 보면|해볼|suggest|propose|提案/i.test(text)) return proposed ? 'alternative' : 'proposal';
  if (/관찰|측정|확인됐|기록됐|observed|measured|測定|観察/i.test(text)) return 'observation';
  if (/맡(?:겠|습니다|기로)|끝내기로|끝냅니다|담당합니다|담당할|will handle|担当します/i.test(text)) return 'action';
  return 'comment';
}

function brief(text: string): string {
  const cleaned = text.replace(/^(?:정정합니다[.,]?|그러면|다른 방법으로|별건으로)\s+/u, '')
    .replace(/[.!。]+$/u, '')
    .replace(/(?:으로|로|을|를) 제안(?:합니다|드립니다)$/u, '')
    .replace(/(?:이|가) 좋겠습니다$/u, '')
    .replace(/(?:으로|로) 정하죠$/u, '')
    .replace(/(?:도 |을 |를 )?생각해 봤어요$/u, '')
    .replace(/(격리|입고|보류|인쇄|발송|검토|승인|유지)(?:합니다|합시다)$/u, '$1')
    .replace(/입니다$/u, '').trim();
  return cleaned || text;
}

export function discussionSteps(turns: readonly Turn[]) {
  const groups: Turn[][] = [];
  for (const turn of [...turns].sort((a, b) => a.startMs - b.startMs)) {
    const last = groups.at(-1);
    const prev = last?.at(-1);
    const who = turn.speakerId || turn.speakerName;
    // Only stitch a visibly unfinished clause from the same nearby speaker.
    if (prev && who && who === (prev.speakerId || prev.speakerName) && turn.startMs - prev.startMs <= 6500
      && /(?:[은는을를의]|\b(?:the|of|to))$/iu.test((/[.!?。！？]/u.test(prev.text) ? prev.excerpt || prev.text : prev.text).trim())
      && !/^(?:정정|별건|다른 주제|by the way|correction)/i.test(turn.text)) {
      last!.push(turn);
    } else groups.push([turn]);
  }
  let proposed = false;
  return groups.map(sources => {
    const text = sources.map(turn => turn.text.trim()).join(' ').replace(/\s+/gu, ' ');
    const relevant = sources.map(turn => turn.excerpt || turn.text).join(' ').replace(/\s+/gu, ' ').trim();
    const kind = kindOf(sources.length > 1 ? relevant : text, proposed);
    if (kind === 'proposal' || kind === 'alternative') proposed = true;
    const branch = conditionParts(text);
    const headline = brief(branch ? text : relevant);
    return { kind, headline, condition: branch?.[0], outcome: branch && brief(branch[1]), sources, first: sources[0]! };
  });
}
