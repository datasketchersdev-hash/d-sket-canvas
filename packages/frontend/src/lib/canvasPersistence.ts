import { create } from 'zustand';
import { api } from '@/lib/api/client';
import {
  smartTransformNode, smartTransformEdge, toJSONCanvasNode, toJSONCanvasEdge,
  type JSONCanvasNode, type JSONCanvasEdge,
} from '@/lib/api/transformers';
import { useCanvasStore } from '@/store/canvasStore';
import { useAuthStore } from '@/store/authStore';
import type { CanvasDocument, CanvasSettings } from '@/types';
import { mergeCanvasVersions, sameCanvasValue } from './canvasVersionMerge';

export interface CanvasContent {
  name: string;
  nodes: JSONCanvasNode[];
  edges: JSONCanvasEdge[];
  settings: CanvasSettings;
  viewport: CanvasDocument['viewport'];
}

interface VersionedContent {
  content: CanvasContent;
  version: number;
}

interface CanvasSnapshot {
  id?: string;
  canvasId?: string;
  name: CanvasContent['name'];
  nodes: CanvasContent['nodes'];
  edges: CanvasContent['edges'];
  settings?: CanvasContent['settings'];
  viewport?: CanvasContent['viewport'];
  version: number;
  updatedAt?: string | number;
}

interface CanvasDeltaEnvelope {
  canvasId: string;
  baseVersion: number;
  version: number;
  nodes?: unknown;
  edges?: unknown;
  name?: string;
  settings?: CanvasContent['settings'];
  viewport?: CanvasContent['viewport'];
}

interface ConflictRecovery {
  canvasId: string;
  base: CanvasContent;
  local: CanvasContent;
  remote: CanvasContent;
  remoteVersion: number;
  paths: string[];
  resolved?: boolean;
  stored?: boolean;
}

interface CanvasPersistenceVisit {
  canvasId: string;
  recoveryKey: string;
  token: symbol;
  base?: VersionedContent;
  pendingSnapshot?: CanvasSnapshot;
  deltaRefresh?: { minimumVersion: number; request: Promise<void> };
  pendingSaves: number;
  draftOnLeave?: CanvasContent;
  pendingRecovery?: ConflictRecovery;
}

const initialRecovery = { conflict: null, lastRecovery: null, blocked: false };
const autosavePending = 'autosave-pending';
export const useSaveRecoveryStore = create<{
  conflict: ConflictRecovery | null;
  lastRecovery: ConflictRecovery | null;
  blocked: boolean;
}>(() => initialRecovery);

const latestVisitTokens = new Map<string, symbol>();
let activeVisit: CanvasPersistenceVisit | null = null;

type Transport = (canvasId: string, payload: CanvasContent & { expectedVersion: number }) => Promise<unknown>;
let wsTransport: Transport | null = null;
export function setCanvasCommitTransport(transport: Transport | null) { wsTransport = transport; }

// Socket.IO's one-million-byte frame limit includes the event envelope.
const MAX_SOCKET_COMMIT_BYTES = 900_000;

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const keyFor = (id: string) => `canvas-save-recovery:${useAuthStore.getState().user?.id ?? 'signed-out'}:${id}`;
const normalizeSettings = (settings?: CanvasSettings): CanvasSettings => ({
  ...useCanvasStore.getInitialState().settings, ...settings,
});

function isActiveVisit(visit: CanvasPersistenceVisit): boolean {
  return activeVisit === visit && keyFor(visit.canvasId) === visit.recoveryKey;
}

function isDisplayedVisit(visit: CanvasPersistenceVisit): boolean {
  return isActiveVisit(visit) && useCanvasStore.getState().canvasId === visit.canvasId;
}

function currentContent(visit: CanvasPersistenceVisit): CanvasContent | undefined {
  const state = useCanvasStore.getState();
  if (!isActiveVisit(visit) || state.canvasId !== visit.canvasId) return;
  return copy({
    name: state.canvasName,
    nodes: state.nodes.map(toJSONCanvasNode),
    edges: state.edges.map(toJSONCanvasEdge),
    settings: state.settings,
    viewport: visit.base?.content.viewport ?? state.viewport,
  });
}

function showContent(visit: CanvasPersistenceVisit, value: CanvasContent, dirty: boolean) {
  if (!isDisplayedVisit(visit)) return;
  useCanvasStore.setState({
    canvasName: value.name, nodes: value.nodes.map(smartTransformNode),
    edges: value.edges.map(smartTransformEdge), settings: normalizeSettings(value.settings), isDirty: dirty,
  });
}

function storeRecovery(visit: CanvasPersistenceVisit, record: ConflictRecovery): boolean {
  if (latestVisitTokens.get(visit.recoveryKey) !== visit.token) return false;
  try {
    localStorage.setItem(visit.recoveryKey, JSON.stringify({ ...record, stored: true }));
    record.stored = true;
  } catch { record.stored = false; }
  return true;
}

function keepRecovery(visit: CanvasPersistenceVisit, record: ConflictRecovery) {
  if (storeRecovery(visit, record) && isDisplayedVisit(visit)) {
    useSaveRecoveryStore.setState({ conflict: record.resolved ? null : record, lastRecovery: record });
  }
}

function clearPendingRecovery(visit: CanvasPersistenceVisit) {
  const record = visit.pendingRecovery;
  if (!record || latestVisitTokens.get(visit.recoveryKey) !== visit.token) return;
  try {
    const pending = JSON.stringify({ ...record, stored: true });
    if (localStorage.getItem(visit.recoveryKey) === pending) localStorage.removeItem(visit.recoveryKey);
  } catch { /* The existing draft is still recoverable. */ }
  visit.pendingRecovery = undefined;
}

function recoveryRecord(
  visit: CanvasPersistenceVisit, base: CanvasContent, local: CanvasContent, remote: VersionedContent, paths: string[],
): ConflictRecovery {
  return { canvasId: visit.canvasId, base, local, remote: remote.content, remoteVersion: remote.version, paths };
}

export function endCanvasPersistence(visit: CanvasPersistenceVisit): void {
  if (activeVisit !== visit) return;
  const { base } = visit;
  const draft = currentContent(visit);
  const saving = visit.pendingSaves > 0;
  const { conflict } = useSaveRecoveryStore.getState();
  visit.draftOnLeave = saving ? draft : undefined;
  activeVisit = null;
  useSaveRecoveryStore.setState(initialRecovery);
  if (base && draft && !conflict && !sameCanvasValue(draft, base.content)) {
    visit.pendingRecovery = recoveryRecord(visit, base.content, draft, base, [saving ? 'save-interrupted' : autosavePending]);
    keepRecovery(visit, visit.pendingRecovery);
  }
}

export function beginCanvasPersistence(canvasId: string): CanvasPersistenceVisit {
  if (activeVisit) endCanvasPersistence(activeVisit);
  const visit = { canvasId, recoveryKey: keyFor(canvasId), token: Symbol(), pendingSaves: 0 };
  latestVisitTokens.set(visit.recoveryKey, visit.token);
  activeVisit = visit;
  useSaveRecoveryStore.setState(initialRecovery);
  return visit;
}

export function initializeCanvasPersistence(canvas: CanvasDocument, visit: CanvasPersistenceVisit): void {
  if (canvas.id !== visit.canvasId || !isActiveVisit(visit)) return;
  visit.base = { content: copy({
    name: canvas.name, nodes: canvas.nodes.map(toJSONCanvasNode), edges: canvas.edges.map(toJSONCanvasEdge),
    settings: normalizeSettings(canvas.settings), viewport: canvas.viewport,
  }), version: canvas.version };
  try {
    const stored = localStorage.getItem(visit.recoveryKey);
    if (stored) {
      const record = JSON.parse(stored) as ConflictRecovery;
      if (record.canvasId === canvas.id && record.local && !record.resolved) {
        if (record.paths?.[0] === autosavePending) {
          const latest = visit.base;
          const merged = mergeCanvasVersions(record.base, record.local, latest.content);
          const dirty = !sameCanvasValue(merged.value, latest.content);
          showContent(visit, merged.value, dirty);
          if (merged.conflicts.length) {
            keepRecovery(visit, recoveryRecord(visit, record.base, record.local, latest, merged.conflicts));
          } else if (dirty) {
            visit.pendingRecovery = recoveryRecord(visit, latest.content, merged.value, latest, [autosavePending]);
            storeRecovery(visit, visit.pendingRecovery);
          } else {
            visit.pendingRecovery = record;
            clearPendingRecovery(visit);
          }
        } else {
          showContent(visit, record.local, true);
          keepRecovery(visit, record);
        }
      }
    }
  } catch { /* Failed recovery reads must never replace server content. */ }

  const pending = visit.pendingSnapshot;
  visit.pendingSnapshot = undefined;
  if (pending) receiveCommittedCanvas(pending);
}

export function expectedCanvasVersion(id: string): number | undefined {
  return activeVisit?.canvasId === id && isActiveVisit(activeVisit) ? activeVisit.base?.version : undefined;
}

function asSnapshot(raw: unknown): CanvasSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return;
  const value = raw as Partial<CanvasSnapshot>;
  if (typeof (value.id ?? value.canvasId) !== 'string' || typeof value.name !== 'string'
      || !Array.isArray(value.nodes) || !Array.isArray(value.edges) || !Number.isFinite(value.version)) return;
  return value as CanvasSnapshot;
}

function contentFromSnapshot(snapshot: CanvasSnapshot, fallback: CanvasContent): VersionedContent {
  return { version: snapshot.version, content: copy({
    name: snapshot.name, nodes: snapshot.nodes, edges: snapshot.edges,
    settings: normalizeSettings(snapshot.settings ?? fallback.settings), viewport: snapshot.viewport ?? fallback.viewport,
  }) };
}

export function receiveCommittedCanvas(raw: unknown): void {
  const snapshot = asSnapshot(raw);
  const visit = activeVisit;
  if (!snapshot || !visit || (snapshot.id ?? snapshot.canvasId) !== visit.canvasId || !isActiveVisit(visit)) return;
  const baseline = visit.base;
  if (baseline && snapshot.version <= baseline.version) return;
  if (!baseline || !isDisplayedVisit(visit) || useCanvasStore.getState().isLoading) {
    const previous = visit.pendingSnapshot;
    if (!previous || snapshot.version > previous.version) visit.pendingSnapshot = snapshot;
    else if (snapshot.version === previous.version && !previous.settings && snapshot.settings) {
      visit.pendingSnapshot = { ...previous, settings: snapshot.settings };
    }
    return;
  }
  const local = currentContent(visit);
  if (!local) return;

  const remote = contentFromSnapshot(snapshot, baseline.content);
  const result = mergeCanvasVersions(baseline.content, local, remote.content);
  if (result.conflicts.length) {
    keepRecovery(visit, recoveryRecord(visit, baseline.content, local, remote, result.conflicts));
    return;
  }

  visit.base = remote;
  const dirty = !sameCanvasValue(result.value, remote.content);
  showContent(visit, result.value, dirty);
  if (!dirty && snapshot.updatedAt !== undefined) {
    const savedAt = new Date(snapshot.updatedAt);
    if (Number.isFinite(savedAt.getTime())) useCanvasStore.getState().setLastSavedAt(savedAt.toISOString());
  }
}

export async function refreshCommittedCanvas(id: string, minimumVersion: number): Promise<void> {
  const visit = activeVisit;
  if (!visit || visit.canvasId !== id || !isActiveVisit(visit) || (visit.base?.version ?? 0) >= minimumVersion) return;
  const raw = await api.get<unknown>(`/canvas/${id}`);
  const snapshot = asSnapshot(raw);
  if (isActiveVisit(visit) && snapshot?.id === id && snapshot.version >= minimumVersion) receiveCommittedCanvas(snapshot);
}

function applyCollectionDelta<T extends { id: string }>(before: T[], raw: unknown): T[] | undefined {
  if (raw === undefined) return before;
  if (!raw || typeof raw !== 'object') return;
  const { removals, upserts, order } = raw as { removals?: unknown; upserts?: unknown; order?: unknown };
  if (!Array.isArray(removals) || !Array.isArray(upserts)) return;

  const byId = new Map(before.map(item => [item.id, item]));
  if (byId.size !== before.length) return;
  const changedIds = new Set<string>();
  for (const id of removals) {
    if (typeof id !== 'string' || !byId.delete(id)) return;
    changedIds.add(id);
  }
  for (const item of upserts) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || changedIds.has(item.id)) return;
    changedIds.add(item.id);
    byId.set(item.id, item as T);
  }
  if (order === undefined) return [...byId.values()];
  if (!Array.isArray(order) || order.length !== byId.size || new Set(order).size !== order.length) return;

  const ordered: T[] = [];
  for (const id of order) {
    const item = typeof id === 'string' ? byId.get(id) : undefined;
    if (!item) return;
    ordered.push(item);
  }
  return ordered;
}

function recoverCanvasDelta(visit: CanvasPersistenceVisit, version: number): Promise<void> {
  if (visit.deltaRefresh) {
    visit.deltaRefresh.minimumVersion = Math.max(visit.deltaRefresh.minimumVersion, version);
    return visit.deltaRefresh.request;
  }
  const refresh = { minimumVersion: version, request: Promise.resolve() };
  visit.deltaRefresh = refresh;
  refresh.request = (async () => {
    let requested: number;
    do {
      requested = refresh.minimumVersion;
      await refreshCommittedCanvas(visit.canvasId, requested);
    } while (isActiveVisit(visit) && refresh.minimumVersion > requested);
  })().finally(() => {
    if (visit.deltaRefresh === refresh) visit.deltaRefresh = undefined;
  });
  return refresh.request;
}

export async function receiveCommittedCanvasDelta(raw: unknown): Promise<void> {
  if (!raw || typeof raw !== 'object') return;
  const delta = raw as Partial<CanvasDeltaEnvelope>;
  const visit = activeVisit;
  const { canvasId, version, baseVersion } = delta;
  if (!visit || canvasId !== visit.canvasId || !isActiveVisit(visit)
    || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return;

  const baseline = visit.base;
  if (baseline && version <= baseline.version) return;
  if (!baseline || baseline.version !== baseVersion || version !== baseline.version + 1) {
    return recoverCanvasDelta(visit, version);
  }

  const { content } = baseline;
  const nodes = applyCollectionDelta(content.nodes, delta.nodes);
  const edges = applyCollectionDelta(content.edges, delta.edges);
  const settings = delta.settings ?? content.settings;
  const viewport = delta.viewport ?? content.viewport;
  if (!nodes || !edges || (delta.name !== undefined && typeof delta.name !== 'string')
    || !settings || typeof settings !== 'object' || Array.isArray(settings)
    || !viewport || ![viewport.x, viewport.y, viewport.zoom].every(Number.isFinite)) {
    return recoverCanvasDelta(visit, version);
  }

  // Apply against the remote baseline; the existing snapshot path merges any unsaved local draft.
  receiveCommittedCanvas({ id: canvasId, version, name: delta.name ?? content.name, nodes, edges, settings, viewport });
}

export function blockCanvasWrites(id: string): void {
  const visit = activeVisit;
  if (!visit || visit.canvasId !== id || !isActiveVisit(visit)) return;
  const local = currentContent(visit);
  if (visit.base && local) {
    keepRecovery(visit, recoveryRecord(visit, visit.base.content, local, visit.base, ['access-revoked']));
  }
  useSaveRecoveryStore.setState({ blocked: true });
}

async function readLatest(visit: CanvasPersistenceVisit, base: CanvasContent): Promise<VersionedContent> {
  const raw = await api.get<unknown>(`/canvas/${visit.canvasId}`);
  const snapshot = asSnapshot(raw);
  if (!snapshot || snapshot.id !== visit.canvasId) throw new Error('Invalid canvas response');
  return contentFromSnapshot(snapshot, base);
}

async function commit(visit: CanvasPersistenceVisit, content: CanvasContent, version: number): Promise<VersionedContent> {
  const payload = { ...content, expectedVersion: version };
  let response: unknown;
  if (wsTransport && new TextEncoder().encode(JSON.stringify(payload)).byteLength <= MAX_SOCKET_COMMIT_BYTES) {
    try { response = await wsTransport(visit.canvasId, payload); }
    catch (error) {
      if ((error as { status?: number }).status !== 0 || !isDisplayedVisit(visit)) throw error;
    }
  }
  // An ambiguous socket timeout uses the same CAS version; it cannot apply twice.
  response ??= await api.patch<unknown>(`/canvas/${visit.canvasId}`, payload);
  const snapshot = asSnapshot(response);
  if (!snapshot || snapshot.id !== visit.canvasId) throw new Error('Invalid canvas save response');
  return contentFromSnapshot(snapshot, content);
}

function preserveDetachedDraft(visit: CanvasPersistenceVisit, local: CanvasContent, remote: VersionedContent) {
  if (!sameCanvasValue(local, remote.content)) {
    keepRecovery(visit, recoveryRecord(visit, remote.content, local, remote, ['save-interrupted']));
  } else {
    clearPendingRecovery(visit);
  }
}

function recoverFailedSave(visit: CanvasPersistenceVisit, draft: CanvasContent, base: VersionedContent, error: unknown) {
  const status = (error as { status?: number }).status;
  const local = currentContent(visit) ?? visit.draftOnLeave ?? draft;
  if (status === 403 || status === 404) {
    keepRecovery(visit, recoveryRecord(visit, base.content, local, base, ['access-revoked']));
    if (isDisplayedVisit(visit)) useSaveRecoveryStore.setState({ blocked: true });
    return;
  }
  if (!isDisplayedVisit(visit)) preserveDetachedDraft(visit, local, base);
}

export async function saveVersionedCanvas(id: string): Promise<void> {
  const visit = activeVisit;
  if (!visit || visit.canvasId !== id || !isDisplayedVisit(visit)) return;
  const { conflict, blocked } = useSaveRecoveryStore.getState();
  if (blocked) throw new Error('Access revoked. Your draft is preserved locally.');
  if (conflict) throw new Error('Resolve the saved conflict before saving.');
  let base = visit.base;
  const original = currentContent(visit);
  if (!base || !original) throw new Error('Canvas version is unavailable. Reload before saving.');

  let candidate = original;
  visit.pendingSaves += 1;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      let saved: VersionedContent;
      try {
        saved = sameCanvasValue(candidate, base.content) ? base : await commit(visit, candidate, base.version);
      } catch (error) {
        if ((error as { status?: number }).status !== 409) {
          recoverFailedSave(visit, candidate, base, error);
          throw error;
        }

        let remote: VersionedContent;
        try { remote = await readLatest(visit, base.content); }
        catch (readError) {
          recoverFailedSave(visit, candidate, base, readError);
          throw readError;
        }
        const draft = currentContent(visit) ?? visit.draftOnLeave ?? original;
        const local = mergeCanvasVersions(original, draft, candidate).value;
        const merged = mergeCanvasVersions(base.content, local, remote.content);
        if (merged.conflicts.length) {
          keepRecovery(visit, recoveryRecord(visit, base.content, local, remote, merged.conflicts));
          throw new Error('Concurrent edits need a choice. Both versions are preserved.');
        }
        if (!isDisplayedVisit(visit)) {
          preserveDetachedDraft(visit, merged.value, remote);
          return;
        }
        base = remote;
        candidate = merged.value;
        continue;
      }

      if (visit.base && visit.base.version > saved.version) saved = visit.base;
      const local = currentContent(visit) ?? visit.draftOnLeave ?? original;
      const after = mergeCanvasVersions(original, local, saved.content);
      visit.base = saved;
      if (after.conflicts.length) {
        keepRecovery(visit, recoveryRecord(visit, original, local, saved, after.conflicts));
        throw new Error('Concurrent edits need a choice. Both versions are preserved.');
      }
      if (!isDisplayedVisit(visit)) {
        preserveDetachedDraft(visit, after.value, saved);
        return;
      }
      const dirty = !sameCanvasValue(after.value, saved.content);
      showContent(visit, after.value, dirty);
      if (!dirty) {
        clearPendingRecovery(visit);
        useCanvasStore.getState().setLastSavedAt(new Date().toISOString());
      }
      return;
    }

    keepRecovery(visit, recoveryRecord(visit, base.content, candidate, base, ['repeated-concurrent-updates']));
    throw new Error('Changes are preserved. Resolve the conflict before retrying.');
  } finally {
    visit.pendingSaves -= 1;
  }
}

export async function resolveSaveRecovery(choice: 'local' | 'remote'): Promise<void> {
  const visit = activeVisit;
  const { conflict: record, blocked } = useSaveRecoveryStore.getState();
  if (!visit || !record || blocked || record.canvasId !== visit.canvasId || !isDisplayedVisit(visit)) return;
  const fetched = await readLatest(visit, record.remote);
  if (!isDisplayedVisit(visit) || useSaveRecoveryStore.getState().conflict !== record) return;
  const latest = visit.base && visit.base.version > fetched.version ? visit.base : fetched;
  const merged = mergeCanvasVersions(record.base, record.local, latest.content);
  visit.base = latest;
  const content = choice === 'local' ? merged.value : latest.content;
  keepRecovery(visit, { ...record, remote: latest.content, remoteVersion: latest.version, resolved: true });
  showContent(visit, content, choice === 'local' && !sameCanvasValue(content, latest.content));
  if (choice === 'local') await saveVersionedCanvas(visit.canvasId);
}
