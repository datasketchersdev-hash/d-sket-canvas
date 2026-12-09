import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), getCanvas: vi.fn(), navigate: vi.fn(), translate: (key: string) => key }));
vi.mock('@/lib/api/client', () => ({ api: mock }));
vi.mock('@/lib/api/canvas', () => ({ getCanvas: mock.getCanvas }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mock.navigate }));
vi.mock('react-i18next', async (loadActual) => ({
  ...await loadActual<typeof import('react-i18next')>(),
  useTranslation: () => ({ t: mock.translate }),
}));
vi.mock('@/store/authStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 'synthetic-user' } }) } }));
import { useCanvasStore } from '@/store/canvasStore';
import { useCanvasLoader } from '@/hooks/useCanvasLoader';
import { beginCanvasPersistence, endCanvasPersistence, initializeCanvasPersistence, saveVersionedCanvas, receiveCommittedCanvas, receiveCommittedCanvasDelta, refreshCommittedCanvas, resolveSaveRecovery,
  useSaveRecoveryStore, setCanvasCommitTransport, expectedCanvasVersion } from '../canvasPersistence';
import { toJSONCanvasNode, toJSONCanvasEdge } from '@/lib/api/transformers';

const fixture = () => ({ id: 'saved', name: 'Synthetic', version: 5, settings: {}, viewport: {x:0,y:0,zoom:1},
  nodes: ['A','B'].map((text,i)=>({ id:'n'+(i+1), type:'text', position:{x:i*300,y:0},
    data:{type:'text',text}, style:{width:260,height:80} })), edges: [] } as any);
const raw = (doc: any) => ({...doc,nodes:doc.nodes.map(toJSONCanvasNode),edges:doc.edges.map(toJSONCanvasEdge)});
const update = (id: string,text: string) => useCanvasStore.getState().updateNode(id,{data:{type:'text',text}});
const backupKey = 'canvas-save-recovery:synthetic-user:saved';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function openCanvas(doc: ReturnType<typeof fixture>) {
  const visit = beginCanvasPersistence(doc.id);
  useCanvasStore.getState().setCanvas(doc.id, doc.name, doc.nodes, doc.edges, doc.viewport, doc.settings);
  initializeCanvasPersistence(doc, visit);
}

beforeEach(() => {
  const reset = beginCanvasPersistence('isolated-test-reset');
  endCanvasPersistence(reset);
  vi.clearAllMocks();localStorage.clear();setCanvasCommitTransport(null);
  openCanvas(fixture());
});

describe('versioned canvas deltas', () => {
  it('rebases an unsaved local edit on a distant node delta without retrieving a full canvas', async () => {
    update('n1', 'local draft');
    const next = raw(fixture());
    await receiveCommittedCanvasDelta({
      canvasId: 'saved', baseVersion: 5, version: 6,
      nodes: { upserts: [{ ...next.nodes[1], text: 'remote change' }], removals: [] },
    });

    expect(useCanvasStore.getState().nodes.map(node => node.data.text)).toEqual(['local draft', 'remote change']);
    expect(useCanvasStore.getState().isDirty).toBe(true);
    expect(expectedCanvasVersion('saved')).toBe(6);
    expect(mock.get).not.toHaveBeenCalled();
  });

  it('applies insertion, removal and explicit draw order as one revision', async () => {
    const next = raw(fixture());
    await receiveCommittedCanvasDelta({
      canvasId: 'saved', baseVersion: 5, version: 6, name: 'Updated title',
      nodes: { upserts: [{ ...next.nodes[0], id: 'n3' }], removals: ['n1'], order: ['n3', 'n2'] },
    });

    expect(useCanvasStore.getState().nodes.map(node => node.id)).toEqual(['n3', 'n2']);
    expect(useCanvasStore.getState().canvasName).toBe('Updated title');
    expect(expectedCanvasVersion('saved')).toBe(6);
  });

  it('coalesces version gaps to a compatible full snapshot and ignores stale or wrong-canvas deltas', async () => {
    const fallback = deferred<ReturnType<typeof raw>>();
    mock.get.mockReturnValueOnce(fallback.promise);
    await receiveCommittedCanvasDelta({ canvasId: 'other', baseVersion: 5, version: 6 });
    await receiveCommittedCanvasDelta({ canvasId: 'saved', baseVersion: 4, version: 5 });
    expect(mock.get).not.toHaveBeenCalled();

    const first = receiveCommittedCanvasDelta({ canvasId: 'saved', baseVersion: 6, version: 7 });
    const second = receiveCommittedCanvasDelta({ canvasId: 'saved', baseVersion: 7, version: 8 });
    const latest = raw(fixture());
    latest.version = 8;
    latest.nodes[1].text = 'recovered';
    fallback.resolve(latest);
    await Promise.all([first, second]);

    expect(mock.get).toHaveBeenCalledTimes(1);
    expect(mock.get).toHaveBeenCalledWith('/canvas/saved');
    expect(expectedCanvasVersion('saved')).toBe(8);
    expect(useCanvasStore.getState().nodes[1]?.data.text).toBe('recovered');
  });

  it('does not overwrite a conflicting local draft when a remote delta edits the same field', async () => {
    update('n1', 'local draft');
    const next = raw(fixture());
    await receiveCommittedCanvasDelta({
      canvasId: 'saved', baseVersion: 5, version: 6,
      nodes: { upserts: [{ ...next.nodes[0], text: 'remote draft' }], removals: [] },
    });

    expect(useCanvasStore.getState().nodes[0]?.data.text).toBe('local draft');
    expect(useSaveRecoveryStore.getState().conflict?.remote.nodes[0]?.text).toBe('remote draft');
    expect(mock.get).not.toHaveBeenCalled();
  });
});

describe('versioned canvas persistence and recovery', () => {
  it('restores a pre-autosave edit after leaving the canvas and rebases it on unrelated newer changes', async () => {
    update('n1', '회의 종료 후 수정');
    openCanvas({ ...fixture(), id: 'another-canvas' });
    expect(mock.patch).not.toHaveBeenCalled();

    const latest = fixture();
    latest.version = 6;
    latest.nodes[1].data.text = '팀원의 추가 메모';
    openCanvas(latest);
    expect(useCanvasStore.getState().nodes.map(node => node.data.text)).toEqual(['회의 종료 후 수정', '팀원의 추가 메모']);
    expect(useCanvasStore.getState().isDirty).toBe(true);
    expect(useSaveRecoveryStore.getState().conflict).toBeNull();

    mock.patch.mockImplementation(async (_id, payload) => ({ ...payload, id: 'saved', version: 7 }));
    await saveVersionedCanvas('saved');
    expect(mock.patch.mock.calls[0]?.[1].expectedVersion).toBe(6);
    expect(localStorage.getItem(backupKey)).toBeNull();
  });

  it('keeps both versions if a pre-autosave draft and a collaborator change the same field', () => {
    update('n1', '내 회의 메모');
    openCanvas({ ...fixture(), id: 'another-canvas' });
    const latest = fixture();
    latest.version = 6;
    latest.nodes[0].data.text = '팀원의 회의 메모';
    openCanvas(latest);
    expect(useCanvasStore.getState().nodes[0].data.text).toBe('내 회의 메모');
    expect(useSaveRecoveryStore.getState().conflict?.remote.nodes[0].text).toBe('팀원의 회의 메모');
  });

  it('sends the loaded version and marks acknowledged content saved',async()=>{
    update('n1','mine');mock.patch.mockImplementation(async(_id,p)=>({...p,id:'saved',version:6}));
    await saveVersionedCanvas('saved');expect(mock.patch.mock.calls[0][1].expectedVersion).toBe(5);
    expect(expectedCanvasVersion('saved')).toBe(6);expect(useCanvasStore.getState().isDirty).toBe(false);
  });
  it('merges independent edits after 409 using the fresh version',async()=>{
    update('n1','mine');const remote=raw(fixture());remote.version=6;remote.nodes[1].text='theirs';
    mock.get.mockResolvedValue(remote);mock.patch.mockRejectedValueOnce({status:409})
      .mockImplementationOnce(async(_id,p)=>({...p,id:'saved',version:7}));
    await saveVersionedCanvas('saved');
    const retry=mock.patch.mock.calls[1][1];expect(retry.expectedVersion).toBe(6);
    expect(retry.nodes.map((n:any)=>n.text)).toEqual(['mine','theirs']);
    expect(useCanvasStore.getState().nodes.map(n=>n.data.text)).toEqual(['mine','theirs']);
  });
  it('same-node conflict preserves both versions and recovers after a reload',async()=>{
    update('n1','mine');const remote=raw(fixture());remote.version=6;remote.nodes[0].text='theirs';
    mock.get.mockResolvedValue(remote);mock.patch.mockRejectedValue({status:409});
    await expect(saveVersionedCanvas('saved')).rejects.toThrow('Both versions');
    expect(useSaveRecoveryStore.getState().conflict?.local.nodes[0].text).toBe('mine');
    expect(useSaveRecoveryStore.getState().conflict?.remote.nodes[0].text).toBe('theirs');
    const doc=fixture();doc.version=6;doc.nodes[0].data.text='theirs';
    openCanvas(doc);
    expect(useCanvasStore.getState().nodes[0].data.text).toBe('mine');
    expect(useSaveRecoveryStore.getState().conflict).not.toBeNull();
  });
  it('explicit local reapplication retains a newer edit on another node',async()=>{
    update('n1','mine');const remote=raw(fixture());remote.version=6;remote.nodes[0].text='theirs';
    receiveCommittedCanvas(remote);
    const latest={...remote,version:7,nodes:remote.nodes.map((n:any)=>({...n,text:n.id==='n2'?'newer remote':n.text}))};
    mock.get.mockResolvedValue(latest);mock.patch.mockImplementation(async(_id,p)=>({...p,id:'saved',version:8}));
    await resolveSaveRecovery('local');
    expect(mock.patch.mock.calls[0][1].nodes.map((n:any)=>n.text)).toEqual(['mine','newer remote']);
    expect(useSaveRecoveryStore.getState().conflict).toBeNull();
    expect(useSaveRecoveryStore.getState().lastRecovery?.local.nodes[0].text).toBe('mine');
  });
  it('keeps edits made while an acknowledgement is pending',async()=>{
    update('n1','first');let done:(v:any)=>void=()=>{};let sent:any;
    mock.patch.mockImplementation((_id,p)=>{sent=p;return new Promise(resolve=>{done=resolve;});});
    const saving=saveVersionedCanvas('saved');update('n2','later');
    done({...sent,id:'saved',version:6});await saving;
    expect(useCanvasStore.getState().nodes.map(n=>n.data.text)).toEqual(['first','later']);
    expect(useCanvasStore.getState().isDirty).toBe(true);
  });
  it('reconnect merges an offline edit with a different server edit and ignores older snapshots',()=>{
    update('n1','offline');const remote=raw(fixture());remote.version=6;remote.nodes[1].text='online';
    receiveCommittedCanvas(remote);expect(useCanvasStore.getState().nodes.map(n=>n.data.text)).toEqual(['offline','online']);
    expect(useCanvasStore.getState().isDirty).toBe(true);receiveCommittedCanvas({...raw(fixture()),version:5});
    expect(useCanvasStore.getState().nodes[1].data.text).toBe('online');
  });
  it('refreshes a missed meeting commit once and retains a pending manual edit', async () => {
    update('n1', 'offline');
    const snapshot = raw(fixture());
    snapshot.version = 6;
    snapshot.nodes.push({ id: 'meeting-node', type: 'text', x: 600, y: 0, width: 200, height: 80,
      text: '회의 결정', role: 'decision', diagramRole: 'decision', sourceTranscriptIds: ['transcript-1'] });
    mock.get.mockResolvedValue(snapshot);

    await refreshCommittedCanvas('saved', 6);
    await refreshCommittedCanvas('saved', 6);

    expect(mock.get).toHaveBeenCalledOnce();
    expect(mock.patch).not.toHaveBeenCalled();
    expect(expectedCanvasVersion('saved')).toBe(6);
    expect(useCanvasStore.getState().isDirty).toBe(true);
    expect(useCanvasStore.getState().nodes.map((node) => node.data.text)).toEqual(['offline', 'B', '회의 결정']);
    expect(useCanvasStore.getState().nodes.at(-1)?.data.sourceTranscriptIds).toEqual(['transcript-1']);
  });
  it('an ambiguous socket timeout cannot duplicate a commit',async()=>{
    update('n1','mine');setCanvasCommitTransport(async()=>{throw {status:0};});
    mock.patch.mockRejectedValue({status:409});
    mock.get.mockImplementation(async()=>({...mock.patch.mock.calls[0][1],id:'saved',version:6}));
    await saveVersionedCanvas('saved');expect(mock.patch).toHaveBeenCalledTimes(1);
    expect(expectedCanvasVersion('saved')).toBe(6);
  });
  it('permission rejection preserves the draft and blocks future writes',async()=>{
    update('n1','private draft');mock.patch.mockRejectedValue({status:403});
    await expect(saveVersionedCanvas('saved')).rejects.toBeDefined();
    expect(useSaveRecoveryStore.getState().blocked).toBe(true);
    expect(useSaveRecoveryStore.getState().conflict?.local.nodes[0].text).toBe('private draft');
    await expect(saveVersionedCanvas('saved')).rejects.toThrow('Access revoked');
    expect(mock.patch).toHaveBeenCalledTimes(1);
  });

  it('saves a multibyte canvas over HTTP before it reaches the socket frame limit', async () => {
    const content = '가'.repeat(310_000);
    update('n1', content);
    const socketCommit = vi.fn();
    setCanvasCommitTransport(socketCommit);
    mock.patch.mockImplementation(async (_id, payload) => ({ ...payload, id: 'saved', version: 6 }));

    await saveVersionedCanvas('saved');

    expect(socketCommit).not.toHaveBeenCalled();
    expect(mock.patch).toHaveBeenCalledOnce();
    expect(mock.patch.mock.calls[0]?.[1].expectedVersion).toBe(5);
    expect(mock.patch.mock.calls[0]?.[1].nodes[0].text).toBe(content);
    expect(expectedCanvasVersion('saved')).toBe(6);
  });

  it.each([403, 404])('a late %s preserves the originating draft and leaves the new canvas writable', async (status) => {
    update('n1', 'draft in A');
    const response = deferred<unknown>();
    mock.patch.mockReturnValueOnce(response.promise);
    const savingA = saveVersionedCanvas('saved');
    const rejected = expect(savingA).rejects.toMatchObject({ status });
    update('n2', 'A edited while saving');
    openCanvas({ ...fixture(), id: 'other' });
    update('n1', 'draft in B');

    response.reject({ status });
    await rejected;
    expect(useSaveRecoveryStore.getState()).toEqual({ conflict: null, blocked: false, lastRecovery: null });
    expect(JSON.parse(localStorage.getItem(backupKey)!).local.nodes.map((node: { text: string }) => node.text))
      .toEqual(['draft in A', 'A edited while saving']);

    mock.patch.mockImplementationOnce(async (_url, payload) => ({ id: 'other', ...payload, version: 6 }));
    await saveVersionedCanvas('other');
    expect(mock.patch).toHaveBeenLastCalledWith('/canvas/other', expect.objectContaining({ expectedVersion: 5 }));
    expect(useCanvasStore.getState().nodes[0]?.data.text).toBe('draft in B');
  });

  it('a late save acknowledgement preserves subsequent edits in A without updating B', async () => {
    update('n1', 'submitted A');
    const response = deferred<unknown>();
    mock.patch.mockReturnValueOnce(response.promise);
    const savingA = saveVersionedCanvas('saved');
    update('n2', 'pending A');
    openCanvas({ ...fixture(), id: 'other' });
    const timestampB = '2026-12-01T10:00:00.000Z';
    useCanvasStore.getState().setLastSavedAt(timestampB);
    update('n1', 'pending B');

    response.resolve({ ...mock.patch.mock.calls[0]?.[1], id: 'saved', version: 6 });
    await savingA;
    expect(useCanvasStore.getState().lastSavedAt).toBe(timestampB);
    expect(useCanvasStore.getState().nodes[0]?.data.text).toBe('pending B');
    expect(useSaveRecoveryStore.getState().conflict).toBeNull();
    const recovery = JSON.parse(localStorage.getItem(backupKey)!);
    expect(recovery.remoteVersion).toBe(6);
    expect(recovery.local.nodes.map((node: { text: string }) => node.text)).toEqual(['submitted A', 'pending A']);

    const latestA = fixture();
    latestA.version = 6;
    latestA.nodes[0].data.text = 'submitted A';
    openCanvas(latestA);
    expect(useCanvasStore.getState().nodes[1]?.data.text).toBe('pending A');
  });

  it('does not let an old visit change recovery after reopening the same canvas', async () => {
    update('n1', 'local A');
    const response = deferred<unknown>();
    mock.patch.mockReturnValueOnce(response.promise);
    const rejected = expect(saveVersionedCanvas('saved')).rejects.toMatchObject({ status: 403 });
    openCanvas({ ...fixture(), id: 'other' });
    openCanvas(fixture());
    const resumedRecovery = useSaveRecoveryStore.getState().conflict;
    const storedRecovery = localStorage.getItem(backupKey);
    expect(resumedRecovery?.local.nodes[0]?.text).toBe('local A');

    response.reject({ status: 403 });
    await rejected;
    expect(useSaveRecoveryStore.getState().blocked).toBe(false);
    expect(useSaveRecoveryStore.getState().conflict).toBe(resumedRecovery);
    expect(localStorage.getItem(backupKey)).toBe(storedRecovery);
  });

  it('stores a detached version conflict under the originating canvas only', async () => {
    update('n1', 'local A');
    const response = deferred<unknown>();
    mock.patch.mockReturnValueOnce(response.promise);
    const savingA = saveVersionedCanvas('saved');
    const rejected = expect(savingA).rejects.toThrow('Both versions');
    const remote = raw(fixture());
    remote.version = 6;
    remote.nodes[0].text = 'server A';
    mock.get.mockResolvedValueOnce(remote);
    update('n2', 'A after request');
    openCanvas({ ...fixture(), id: 'other' });
    update('n1', 'local B');

    response.reject({ status: 409 });
    await rejected;
    expect(useSaveRecoveryStore.getState().conflict).toBeNull();
    expect(useCanvasStore.getState().nodes[0]?.data.text).toBe('local B');
    const recovery = JSON.parse(localStorage.getItem(backupKey)!);
    expect(recovery.local.nodes.map((node: { text: string }) => node.text)).toEqual(['local A', 'A after request']);
    expect(recovery.remote.nodes[0].text).toBe('server A');
  });

  it('keeps A recovery pending if an in-flight recovery choice outlives the editor', async () => {
    update('n1', 'local A');
    const remote = raw(fixture());
    remote.version = 6;
    remote.nodes[0].text = 'server A';
    receiveCommittedCanvas(remote);
    const response = deferred<unknown>();
    mock.get.mockReturnValueOnce(response.promise);
    const resolving = resolveSaveRecovery('local');

    openCanvas({ ...fixture(), id: 'other' });
    update('n1', 'local B');
    response.resolve(remote);
    await resolving;

    expect(mock.patch).not.toHaveBeenCalled();
    expect(useCanvasStore.getState().nodes[0]?.data.text).toBe('local B');
    expect(useSaveRecoveryStore.getState().lastRecovery).toBeNull();
    const savedRecovery = JSON.parse(localStorage.getItem(backupKey)!);
    expect(savedRecovery.resolved).not.toBe(true);
    expect(savedRecovery.local.nodes[0].text).toBe('local A');
  });

  it('replays the newest websocket snapshot received before the initial GET finishes', async () => {
    const http = deferred<ReturnType<typeof fixture>>();
    mock.getCanvas.mockReturnValueOnce(http.promise);
    const fitView = vi.fn();
    renderHook(() => useCanvasLoader({ canvasId: 'loading', fitView }));
    await waitFor(() => expect(mock.getCanvas).toHaveBeenCalledWith('loading', expect.any(AbortSignal)));
    expect(useCanvasStore.getState().isLoading).toBe(true);

    const latest = raw({ ...fixture(), id: 'loading', version: 6 });
    latest.nodes[1].text = 'newest websocket version';
    receiveCommittedCanvas(latest);
    receiveCommittedCanvas(raw({ ...fixture(), id: 'loading', version: 4 }));
    receiveCommittedCanvas(raw({ ...fixture(), id: 'another-canvas', version: 10 }));

    await act(async () => { http.resolve({ ...fixture(), id: 'loading', version: 5 }); });
    await waitFor(() => expect(expectedCanvasVersion('loading')).toBe(6));
    expect(useCanvasStore.getState().nodes[1]?.data.text).toBe('newest websocket version');
    expect(useCanvasStore.getState().isDirty).toBe(false);
    expect(mock.patch).not.toHaveBeenCalled();
  });
});
