import type { MeetingAgenda } from '../../../entities/meeting-session.entity';

type Topic = MeetingAgenda['topics'][number];
export type AgendaRouting = 'continuation' | 'independent';
export type LiveTopicChange = Topic & { routing?: AgendaRouting };
export type AgendaTransition = 'new' | 'return';

const genericWords = new Set([
  '안건',
  '주제',
  '논의',
  '검토',
  '방법',
  '정리',
  '내용',
  '사항',
  '관련',
  '회의',
  '안내',
  '계획',
  '성공',
  '확인',
  'topic',
  'agenda',
  'discussion',
  'review',
  'update',
  'information',
  'plan',
  'the',
  'for',
  'and',
  'about',
]);
const koreanParticle =
  /(?:으로부터|으로도|에서는|에게는|으로는|까지는|이라면|이라도|부터|까지|으로|에서|에게|하고|이랑|과|와|의|은|는|이|가|도|를|을|에|로)$/u;
const evidenceFillers = new Set([
  '있어요',
  '없어요',
  '합니다',
  '했어요',
  '해요',
  '주세요',
  '좋겠어요',
  '해야',
  '됩니다',
  '맞아요',
  'will',
  'with',
  'have',
  'this',
  'that',
  'from',
  'need',
  'should',
  'please',
]);

export const agendaLabelKey = (text: string): string =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

function terms(text: string): Set<string> {
  const values = agendaLabelKey(text).match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(
    values
      .map(value =>
        value.length > 2 && /\p{Script=Hangul}/u.test(value)
          ? value.replace(koreanParticle, '')
          : value,
      )
      .filter(value => value.length > 1 && !genericWords.has(value)),
  );
}

function intersection(first: Set<string>, second: Set<string>): number {
  return [...first].filter(value => second.has(value)).length;
}

function stringsInclude(text: string, phrase: string): boolean {
  return !!phrase && agendaLabelKey(text).includes(agendaLabelKey(phrase));
}

export function agendaTransition(text: string): AgendaTransition | undefined {
  const line = agendaLabelKey(text);
  if (
    /(?:아까|앞서|앞에서|이전).{0,24}(?:다시|돌아가|이어서|안건|주제)|(?:앞선|이전) (?:안건|주제)(?:으로|로)|(?:return(?:ing)?|go(?:ing)? back|back)\s+to\b|(?:先ほど|前の|さっき).{0,24}(?:戻る|戻って)|回到(?:刚才|之前|前面)/iu.test(
      line,
    )
  ) {
    return 'return';
  }
  if (
    /(?:별개로|별도로|별도|다른|새로운|다음|두 번째)\s*(?:안건|주제|이야기)|(?:별개로|별도로)(?:\s|,)|(?:이제|그러면).{0,30}(?:넘어가|넘어갈|옮겨)|(?:moving on to|separately,|next agenda item)|(?:次の議題|別の話題)|(?:下一个议题|另一个话题)/iu.test(
      line,
    )
  ) {
    return 'new';
  }
  if (/^잠깐\s*,?\s*[^.!?]{2,36}?도\s*(?:얘기|이야기|논의|검토)/u.test(line)) return 'new';
  return undefined;
}

export function opensDeclaredAgenda(text: string): boolean {
  const line = agendaLabelKey(text);
  return /(?:부터|먼저)\s*(?:볼게요|볼까요|보겠습니다|살펴볼게요|살펴보겠습니다|확인할게요|확인하겠습니다|검토할게요|검토하겠습니다)|^(?:(?:let['’]s|we['’]ll|we will|i['’]ll|i will)\s+)?start with\b|^まず[^。！？、]{1,28}(?:から|を)(?:見て|確認|検討)|^(?:我们)?先(?:来)?(?:看|确认|讨论)/iu.test(
    line,
  );
}

function returnMention(text: string): string {
  const line = agendaLabelKey(text);
  return (
    line.match(
      /(?:아까|앞서|앞에서|이전|앞선)\s*([^,.!?]{2,42}?)(?:으?로|에)\s*(?:돌아가|다시|이어서)/u,
    )?.[1] ??
    line.match(
      /(?:return(?:ing)?|go(?:ing)? back|back)\s+to\s+(?:the\s+)?([^,.!?;:]{2,54})/u,
    )?.[1] ??
    line.match(/(?:先ほどの|前の|さっきの)\s*([^。！？、]{2,36}?)(?:に|へ)戻/u)?.[1] ??
    line.match(/回到(?:刚才的?|之前的?|前面的?)\s*([^。！？、，]{2,36})/u)?.[1] ??
    ''
  ).trim();
}

/** The beginning of a topic's evidence usually contains its original name. */
export function agendaAnchorRefs(topic: Topic): string[] {
  return topic.refs.slice(0, 4);
}

export function findReturnedAgenda(
  topics: readonly Topic[],
  fromIds: readonly string[] | undefined,
  utterance: string,
  sources: ReadonlyMap<string, string>,
): Topic | undefined {
  const mention = returnMention(utterance);
  const mentionTerms = terms(mention || utterance);
  const scores = topics
    .map(topic => {
      const label = topic.label;
      const sharedTitle = intersection(mentionTerms, terms(label));
      const anchors = agendaAnchorRefs(topic);
      const anchored = anchors.reduce((score, id, index) => {
        const source = sources.get(id) ?? '';
        return Math.max(
          score,
          stringsInclude(source, mention)
            ? index === 0
              ? 7
              : 5
            : Math.min(3, intersection(mentionTerms, terms(source))),
        );
      }, 0);
      const fromActive = topic.id ? (fromIds?.includes(topic.id) ?? false) : false;
      const description = topic.details.map(detail => detail.label).join(' ');
      const score =
        (stringsInclude(label, mention) ? 10 : 3 * sharedTitle) +
        (stringsInclude(description, mention) ? 3 : 0) +
        anchored;
      return { topic, score, fromActive };
    })
    .sort((a, b) => b.score - a.score || Number(a.fromActive) - Number(b.fromActive));

  const [first, second] = scores;
  if (
    first?.score &&
    (!second || first.score > second.score || (!first.fromActive && second.fromActive))
  ) {
    return first.topic;
  }
  const earlier = scores.filter(entry => !entry.fromActive);
  return !mention && fromIds?.length && earlier.length === 1 ? earlier[0]?.topic : undefined;
}

function openingSourceContinuity(
  before: Topic,
  after: Topic,
  sharedLabelTerms: ReadonlySet<string>,
  sourceTexts: ReadonlyMap<string, string>,
): boolean {
  return agendaAnchorRefs(before).some(beforeId => {
    const beforeTerms = terms(sourceTexts.get(beforeId) ?? '');
    return agendaAnchorRefs(after).some(afterId => {
      if (beforeId === afterId) return false;
      const afterTerms = terms(sourceTexts.get(afterId) ?? '');
      const shared = [...beforeTerms].filter(
        word => afterTerms.has(word) && !evidenceFillers.has(word) && /\p{L}/u.test(word),
      );
      return shared.length >= 2 && shared.some(word => !sharedLabelTerms.has(word));
    });
  });
}

export function findAgendaContinuation<T extends Topic>(
  topics: readonly T[],
  update: LiveTopicChange,
  openingSources?: ReadonlyMap<string, string>,
): T | undefined {
  if (!topics.length) return undefined;
  const words = terms(update.label);
  const scored = topics.map(topic => {
    const oldWords = terms(topic.label);
    const sharedLabelTerms = new Set([...words].filter(word => oldWords.has(word)));
    const keywordMatch = sharedLabelTerms.size;
    const sourceMatch = topic.refs.some(id => update.refs.includes(id));
    const sharesOpeningContext =
      keywordMatch > 0 &&
      !!openingSources &&
      openingSourceContinuity(topic, update, sharedLabelTerms, openingSources);
    return {
      topic,
      score: keywordMatch * 3 + Number(sourceMatch) + Number(sharesOpeningContext),
      sharedSubject:
        keywordMatch >= 2 && keywordMatch >= Math.min(words.size, oldWords.size) * 0.67,
      sharesAnchoredSubject: keywordMatch > 0 && sourceMatch,
      sharesOpeningContext,
    };
  });
  const eligible =
    update.routing === 'independent'
      ? scored.filter(
          option =>
            option.sharedSubject || option.sharesAnchoredSubject || option.sharesOpeningContext,
        )
      : scored;
  const [first, ...rest] = eligible;
  return first
    ? rest.reduce((winner, option) => (option.score >= winner.score ? option : winner), first).topic
    : undefined;
}
