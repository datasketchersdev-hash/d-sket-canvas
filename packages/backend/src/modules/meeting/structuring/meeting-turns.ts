import type { MeetingTurn } from '../../../entities/canvas.entity';
import { isRecord } from '../../../common/guards/type-guards';
import type { StructuringResult } from './structuring-strategy.interface';

const greetingOnly = /^(?:안녕(?:하세요|하십니까)?|감사합니다|고맙습니다|hello|hi|thank you|thanks|こんにちは|ありがとうございます)[.!?。！？\s]*$/iu;

function phrases(text: string) {
  return text.trim().split(/\n+|(?<=[.!?。！？])\s+(?=\S)/u).map(part => part.trim()).filter(Boolean);
}

function terms(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .map(word => word.replace(/(?:에서는|에서|까지|으로|은|는|을|를|이|가)$/u, ''))
    .filter(word => word.length >= 2 && !/^(합니다|했습니다|됩니다|그리고|the|and)$/u.test(word)));
}

function affinity(quote: string, topic: string): number {
  const known = terms(topic);
  let best = 0;
  for (const part of phrases(quote)) {
    const matches = [...terms(part)].filter(word => known.has(word)).length;
    best = Math.max(best, matches);
  }
  return best;
}

/** Display excerpts are always verbatim. Keep conditions, negation and quantities in the selected clause. */
export function sourceExcerpt(turn: MeetingTurn, topic: string, suggestion: unknown): string | undefined {
  const parts = phrases(turn.text);
  const ranked = parts.map(part => ({ part, score: affinity(part, topic) })).sort((a, b) => b.score - a.score);
  const clause = ranked.length > 1 && ranked[0]!.score > ranked[1]!.score ? ranked[0]!.part : turn.text.trim();
  if (typeof suggestion === 'string' && suggestion.trim().length >= 3 && suggestion.length <= 120 && clause.includes(suggestion.trim())) {
    const guard = clause.match(/\d+(?:[.:,]\d+)*|[월화수목금토일]요일|오전|오후|미만|이상|이하|초과|아직|않|없|못|보류|가능성|(?:이|으|하|되|다)면|맡|격리|입고|미확인|정상|\b(?:if|unless|not|never|might)\b/giu) ?? [];
    const sourceTerms = terms(clause);
    const coverage = [...sourceTerms].filter(term => suggestion.includes(term)).length;
    if (suggestion.trim() !== turn.text.trim() && guard.every(token => suggestion.includes(token))
      && coverage >= Math.ceil(sourceTerms.size / 2)) return suggestion.trim();
  }
  return clause !== turn.text.trim() && clause.length <= 120 ? clause : undefined;
}

export function transcriptForModel(text: string, turns: MeetingTurn[]): string {
  if (!turns.length) return text;
  const speakers = new Map<string, string>();
  const entries = turns.map((turn, index) => {
    const key = turn.speakerId ?? turn.speakerName;
    if (key && !speakers.has(key)) speakers.set(key, `S${speakers.size + 1}`);
    return { ref: `T${index + 1}`, atMs: turn.startMs, speaker: key ? speakers.get(key) : null,
      name: turn.speakerName, quote: turn.text };
  });
  return `${text}\n[Chronological source turns]\n${entries.map(entry => JSON.stringify(entry)).join('\n')}`;
}

/** Resolve the model's short references against this batch, never against names in its prose. */
export function resolveTurnReferences(result: StructuringResult, turns: MeetingTurn[], fallbackTitle?: string, existingNodes: unknown[] = []): void {
  if (!turns.length) return;
  const byRef = new Map(turns.map((turn, index) => [`T${index + 1}`, turn.id]));
  const nodeData = [
    ...result.additions.filter(item => item.type === 'node').map(item => item.data),
    ...result.modifications.map(item => item.updates),
  ];
  const represented = new Set<string>();
  for (const raw of nodeData) {
    const data = isRecord(raw.data) ? raw.data : raw;
    const refs = Array.isArray(data.sourceTranscriptIds) ? data.sourceTranscriptIds : [];
    const cited = new Set(refs.map(ref => byRef.get(String(ref)) ?? ref));
    let sources = turns.filter(turn => cited.has(turn.id));
    if (!sources.length) {
      const quote = typeof data.sourceQuote === 'string' ? data.sourceQuote.trim() : '';
      const matches = quote ? turns.filter(turn => turn.text.includes(quote)) : [];
      if (matches.length === 1) sources = matches;
      else if (turns.length === 1 && nodeData.length === 1) sources = turns;
    }
    data.sourceTranscriptIds = sources.map(turn => turn.id);
    for (const turn of sources) represented.add(turn.id);
    if (data !== raw) raw.sourceTranscriptIds = data.sourceTranscriptIds;
  }
  if (fallbackTitle && result.commitAction !== 'ignore' && result.commitAction !== 'pending') {
    const candidates = [
      ...result.additions.filter(item => item.type === 'node').map(item => ({ id: item.id, data: item.data, existing: false })),
      ...existingNodes.filter(isRecord).filter(n => typeof n.id === 'string' && !result.removals.includes(String(n.id)))
        .map(n => ({ id: String(n.id), data: n, existing: true })),
    ];
    const missing: MeetingTurn[] = [];
    for (const turn of turns) {
      if (represented.has(turn.id) || greetingOnly.test(turn.text.trim())) continue;
      const matches = candidates.map(candidate => ({ candidate,
        score: affinity(turn.text, `${candidate.data.label ?? ''} ${candidate.data.text ?? ''}`),
      })).sort((a, b) => b.score - a.score);
      const top = matches[0];
      if (!top || top.score < 2 || top.score === matches[1]?.score) { missing.push(turn); continue; }
      let target = top.candidate.data;
      if (top.candidate.existing) {
        let mod = result.modifications.find(item => item.id === top.candidate.id);
        if (!mod) { mod = { id: top.candidate.id, updates: {} }; result.modifications.push(mod); }
        target = mod.updates;
      }
      target.sourceTranscriptIds = [...new Set([...(Array.isArray(target.sourceTranscriptIds) ? target.sourceTranscriptIds : []), turn.id])];
    }
    if (missing.length) result.additions.push({ id: `turns-${missing[0]!.id}`, type: 'node',
      data: { role: 'agenda', label: sourceTitle(missing[0]!.text, fallbackTitle), sourceTranscriptIds: missing.map(turn => turn.id) } });
  }
}

function sourceTitle(quote: string, fallback: string) {
  const first = phrases(quote)[0] || fallback;
  return first.length > 32 ? first.slice(0, 31) + '…' : first;
}

/** Restore an elided Korean modifier only when the same modifier/noun pair is in a cited utterance. */
function groundedTitle(title: string, turns: MeetingTurn[]): string {
  const words = title.split(/\s+/u);
  const originals = turns.map(turn => turn.text.match(/[가-힣]+/gu) ?? []);
  for (let i = 0; i + 1 < words.length; i++) {
    const word = words[i]!;
    const noun = words[i + 1]!;
    if (!/^[가-힣]+$/u.test(word) || !/^[가-힣]+$/u.test(noun)) continue;
    for (const sentence of originals) {
      const pos = sentence.findIndex((token, j) => (token === word + '는' || token === word + '던')
        && (sentence[j + 1] === noun || sentence[j + 1]?.replace(/[을를이가은는]$/u, '') === noun));
      if (pos < 0) continue;
      words[i] = sentence[pos]!;
      const subject = sentence[pos - 1];
      if (i > 0 && subject && (subject === words[i - 1] + '이' || subject === words[i - 1] + '가')) words[i - 1] = subject;
      break;
    }
  }
  return words.join(' ');
}

// A dependency concerns two activities. Mere order of mention does not provide one.
function prerequisiteLabel(text: string, earlier: string): string | undefined {
  if (earlier.length < 2) return;
  const at = text.toLowerCase().lastIndexOf(earlier.toLowerCase());
  if (at < 0) return;
  const after = text.slice(at + earlier.length);
  if (/^(?:이|가|을|를|의)?\s*(?:완료|승인|확인|종료|끝|시작|통과)[^.!?。]{0,12}?(?:해야|나야|돼야|되어야|한 뒤|된 뒤|난 뒤|한 후|된 후|난 후)/u.test(after)) return '선행 조건';
  if (/^(?:이|가|을|를)?\s*(?:이후에|후에|다음에)/u.test(after)) return '이후';
  if (/\b(?:after|only once|depends on)\s+(?:the\s+)?$/i.test(text.slice(0, at))) return 'after';
  return undefined;
}

function orderedActivities(response: Record<string, unknown>, turns: MeetingTurn[], existing: { label?: string | undefined }[]) {
  const activities = isRecord(response.activities) ? response.activities : {};
  const prior = new Map<string, string>(existing.flatMap((topic, i) => topic.label ? [[topic.label, `N${i + 1}`] as const] : []));
  const stages = turns.flatMap((turn, i) => {
    const ref = `T${i + 1}`;
    const declared = turn.text.match(/(?:작업|단계|절차|순서)[은는]\s+([^.!?。\n]{2,40}?)(?:입니다|이에요|예요)(?:[.!?。\s]|$)/u)?.[1];
    const activity = declared ?? activities[ref];
    if (typeof activity !== 'string' || activity.length < 2 || activity.length > 50 || !turn.text.includes(activity)) return [];
    const parents = [...prior].filter(([title]) => title !== activity && prerequisiteLabel(turn.text, title));
    const parent = parents.length === 1 ? parents[0] : undefined;
    prior.set(activity, ref);
    return [{ title: activity, declared: !!declared, turns: [ref], relatedTo: parent?.[1], relation: parent && prerequisiteLabel(turn.text, parent[0]) }];
  });
  const connected = new Set(stages.flatMap(stage => stage.relatedTo ? [stage.relatedTo, ...stage.turns] : []));
  return stages.filter(stage => stage.declared || connected.has(stage.turns[0]!));
}

export const DISCUSSION_PROMPT = `Group the supplied turns by the subject people are discussing, in order of first mention.
A proposal, objection, reply, correction and agreement about one subject belong to ONE topic even when the speaker changes.
A substantive question is a topic. Standalone greetings and filler can be ignored. Discussing recognition errors is substantive.
Title each topic with a natural short noun phrase in the meeting language (usually 2–5 words). Do not copy the opening question as the heading.
Return JSON only: {"topics":[{"title":"short subject","existing":null,"turns":["T1","T2"],"relatedTo":null,"relation":null}],"ignored":[],"highlights":{"T1":"short exact phrase from T1"},"activities":{}}.
For a procedure, activities maps each turn ref to the verbatim name of its main activity. Separate dependent activities, not alternative outcomes of one condition.
Each input ref belongs to one topic or to ignored. Reuse an existing N ref when the discussion returns to that subject.
For an explicit dependency or explanation, relatedTo can be an existing N ref or a turn ref T from the earlier topic. Use a short relation label. Mere succession needs no edge.
For each highlight copy a meaningful clause verbatim. Keep the subject, quantities, uncertainty, conditions and negatives. Keep conflicting alternatives on one subject. A correction belongs with its original subject even after an unrelated topic. A cut-off sentence and its continuation belong together. Never generate speaker names or rewrite the quotes.`;

export function discussionResult(
  plan: unknown, turns: MeetingTurn[], existing: { id: string; label?: string | undefined }[], fallbackTitle: string,
): StructuringResult {
  const result: StructuringResult = { detectedStrategy: 'hybrid', additions: [], modifications: [], removals: [] };
  const response = isRecord(plan) ? plan : {};
  const refs = turns.map((_, i) => `T${i + 1}`);
  const taken = new Set<string>();
  const known = new Map(existing.map((node, i) => [`N${i + 1}`, node]));
  const topics: Record<string, unknown>[] = [...orderedActivities(response, turns, existing),
    ...(Array.isArray(response.topics) ? response.topics.filter(isRecord) : [])];
  const groups = new Map<string, { title: string; refs: string[]; existing: boolean; parent?: string; relation?: string }>();
  for (const topic of topics) {
    const title = typeof topic.title === 'string' ? topic.title.trim().slice(0, 120) : '';
    const topicRefs = topic.turns;
    if (!title || !Array.isArray(topicRefs)) continue;
    const cited = refs.filter(ref => topicRefs.includes(ref) && !taken.has(ref));
    if (!cited.length) continue;
    const previous = known.get(String(topic.existing)) ?? existing.find(node => node.label === title);
    const key = previous?.id ?? title;
    const group = groups.get(key) ?? { title, refs: [], existing: !!previous };
    group.refs.push(...cited);
    for (const ref of cited) taken.add(ref);
    if (typeof topic.relatedTo === 'string' && typeof topic.relation === 'string' && topic.relation.trim()) {
      group.parent = topic.relatedTo;
      group.relation = topic.relation.trim().slice(0, 100);
    }
    groups.set(key, group);
  }
  // A model may mark half of a sentence as filler at an audio boundary. Keep that
  // contribution unless the entire turn is an identifiable standalone greeting.
  const ignored = new Set(Array.isArray(response.ignored) ? response.ignored : []);
  const unassigned = refs.filter((ref, i) => {
    if (taken.has(ref)) return false;
    const words = turns[i]!.text.trim().replace(/[.!?。！？]+$/u, '').trim();
    return !(ignored.has(ref) && greetingOnly.test(words));
  });
  if (unassigned.length) groups.set('\u0000', { title: sourceTitle(turns[refs.indexOf(unassigned[0]!)]!.text, fallbackTitle), refs: unassigned, existing: false });

  // Use the recorded order even if the model returned topics or references out of order.
  const firstTurn = (group: { refs: string[] }) => refs.findIndex(ref => group.refs.includes(ref));
  const endpoints = new Map(existing.map((node, i) => [`N${i + 1}`, node.id]));
  for (const [key, group] of [...groups].sort(([, a], [, b]) => firstTurn(a) - firstTurn(b))) {
    const ids = turns.filter((_, i) => group.refs.includes(refs[i]!)).map(turn => turn.id);
    const highlights = isRecord(response.highlights) ? response.highlights : {};
    const excerpts = Object.fromEntries(group.refs.map(ref => [turns[refs.indexOf(ref)]!.id, highlights[ref]])
      .filter(([, value]) => typeof value === 'string'));
    const evidence = { sourceTranscriptIds: ids, ...(Object.keys(excerpts).length ? { excerpts } : {}) };
    const id = group.existing ? key : `topic-${ids[0]}`;
    if (group.existing) {
      result.modifications.push({ id: key, updates: evidence });
    } else {
      const title = groundedTitle(group.title, turns.filter(turn => ids.includes(turn.id)));
      result.additions.push({ id, type: 'node', data: { type: 'text', role: 'agenda', label: title,
        text: title, ...evidence } });
    }
    const parent = group.parent && endpoints.get(group.parent);
    if (parent && parent !== id) result.additions.push({ id: `link-${ids[0]}`, type: 'edge',
      data: { source: parent, target: id, label: group.relation } });
    for (const ref of group.refs) endpoints.set(ref, id);
  }
  result.commitAction = groups.size ? 'create' : 'ignore';
  return result;
}
