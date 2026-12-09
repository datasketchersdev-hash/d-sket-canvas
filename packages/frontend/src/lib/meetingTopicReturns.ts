import type { Node } from '@xyflow/react';
import type { CanvasNodeData } from '@/types';

const cache = new WeakMap<Node[], Map<string, string>>();

/** Mark a returning topic only when another topic actually intervened. */
export function meetingTopicReturns(nodes: Node[]): Map<string, string> {
  const cached = cache.get(nodes);
  if (cached) return cached;
  type Entry = { id: string; at: number; topic: string; title: string };
  const sessions = new Map<string, Map<string, Entry | null>>();
  for (const node of nodes) {
    const session = /^meeting-([0-9a-f-]{36})-/i.exec(node.id)?.[1];
    const data = node.data as Partial<CanvasNodeData>;
    if (!session || !data.speakerTurns?.length) continue;
    const turns = sessions.get(session) ?? new Map<string, Entry | null>();
    for (const turn of data.speakerTurns) {
      // A turn cited by multiple cards cannot establish a change of subject.
      turns.set(turn.id, turns.has(turn.id) ? null : { id: turn.id, at: turn.startMs, topic: node.id, title: data.label || '' });
    }
    sessions.set(session, turns);
  }
  const returns = new Map<string, string>();
  for (const turns of sessions.values()) {
    const seen = new Set<string>();
    let previous: Entry | undefined;
    for (const turn of [...turns.values()].filter((t): t is Entry => !!t).sort((a, b) => a.at - b.at)) {
      if (previous?.title && previous.at < turn.at && previous.topic !== turn.topic && seen.has(turn.topic)) returns.set(turn.id, previous.title);
      previous = turn;
      seen.add(turn.topic);
    }
  }
  cache.set(nodes, returns);
  return returns;
}
