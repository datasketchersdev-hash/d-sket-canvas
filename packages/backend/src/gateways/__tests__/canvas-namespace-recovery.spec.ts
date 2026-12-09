import { CanvasGateway } from '../canvas.gateway';

describe('actual gateway namespace room handling', () => {
  const make = () => {
    const sync = {
      checkCanvasAccess: jest.fn(async (_id: string, user: string) => {
        if (user === 'revoked') throw new Error('Denied');
      }),
    };
    const gateway = new CanvasGateway(sync as any, {} as any, {} as any, {} as any,
      { get: (_key: string, fallback: unknown) => fallback } as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);

    const rooms = new Map<string, Set<string>>();
    const addSocket = (
      id: string,
      userId: string,
      canvasId: string,
      joined: string[],
      meetingCanvasIds: Record<string, string> = {},
      supportsCanvasDelta?: boolean,
    ) => {
      for (const name of joined) {
        const members = rooms.get(name) ?? new Set<string>();
        members.add(id);
        rooms.set(name, members);
      }
      const joinedRooms = new Set(joined);
      return {
        id,
        data: { userId, canvasId, meetingCanvasIds, supportsCanvasDelta },
        rooms: joinedRooms,
        emit: jest.fn(),
        leave: jest.fn(async (name: string) => {
          rooms.get(name)?.delete(id);
          joinedRooms.delete(name);
        }),
      };
    };

    const allowed = addSocket('allowed-socket', 'allowed', 'canvas', ['canvas:canvas', 'meeting:one', 'meeting-access:canvas'], { one: 'canvas' });
    const revoked = addSocket('revoked-socket', 'revoked', 'canvas', ['canvas:canvas', 'meeting:one', 'meeting-access:canvas'], { one: 'canvas' });
    const meetingOnly = addSocket(
      'meeting-only', 'revoked', 'other',
      ['canvas:other', 'meeting:one', 'meeting:two', 'meeting-access:canvas', 'meeting-access:other'],
      { one: 'canvas', two: 'other' },
    );
    const emit = jest.fn();
    const sockets = new Map([['allowed-socket', allowed], ['revoked-socket', revoked], ['meeting-only', meetingOnly]]);
    const remote: Array<ReturnType<typeof addSocket>> = [];
    const fetchSockets = jest.fn(async () => [...sockets.values(), ...remote]);
    const to = jest.fn(() => ({ emit }));
    const namespace = {
      adapter: { rooms },
      sockets,
      in: jest.fn(() => ({ fetchSockets })),
      to,
      local: { to: jest.fn(() => ({ emit })) },
    };
    gateway.server = namespace as any;
    const findOne = jest.fn(async () => ({ id: 'canvas', version: 2, nodes: [] }));
    gateway.setCanvasService({ findOne } as any);
    return { gateway, namespace, rooms, allowed, revoked, meetingOnly, emit, to, findOne, remote, addSocket, fetchSockets, sync };
  };

  it('prunes both canvas and meeting-only sockets before broadcasting a commit', async () => {
    const { gateway, rooms, allowed, revoked, meetingOnly, emit } = make();
    allowed.data.supportsCanvasDelta = true;

    await gateway.handleCanvasCommitted({ canvasId: 'canvas', userId: 'allowed' });

    expect(rooms.get('canvas:canvas')).toEqual(new Set(['allowed-socket']));
    expect(rooms.get('meeting:one')).toEqual(new Set(['allowed-socket']));
    expect(revoked.leave).toHaveBeenCalledWith('canvas:canvas');
    expect(meetingOnly.leave).toHaveBeenCalledWith('meeting:one');
    expect(meetingOnly.emit).not.toHaveBeenCalled();
    expect(meetingOnly.leave.mock.invocationCallOrder[0]).toBeLessThan(emit.mock.invocationCallOrder[0]!);
    expect(emit).toHaveBeenCalledWith('canvas:committed', expect.objectContaining({
      canvas: expect.objectContaining({ version: 2 }),
    }));
  });

  it('sends a delta to capable sockets on every instance and a snapshot to authorised legacy sockets only', async () => {
    const { gateway, allowed, remote, addSocket, to, emit, findOne, sync } = make();
    allowed.data.supportsCanvasDelta = true;
    remote.push(addSocket('remote-delta', 'allowed', 'canvas', ['canvas:canvas'], {}, true));
    remote.push(addSocket('remote-legacy', 'legacy-viewer', 'canvas', ['canvas:canvas']));
    const denied = addSocket('remote-denied', 'revoked', 'other', ['canvas:canvas', 'canvas:other']);
    remote.push(denied);
    const delta = { canvasId: 'canvas', baseVersion: 1, version: 2, name: 'Updated name' };

    await gateway.handleCanvasCommitted({ canvasId: 'canvas', userId: 'allowed', delta });

    expect(to).toHaveBeenCalledWith(['allowed-socket', 'remote-delta']);
    expect(to).toHaveBeenCalledWith(['remote-legacy']);
    expect(to.mock.calls.flat(2)).not.toContain('remote-denied');
    expect(denied.leave).toHaveBeenCalledWith('canvas:canvas');
    expect(denied.rooms.has('canvas:other')).toBe(true);
    expect(sync.checkCanvasAccess.mock.calls.filter(([, user]) => user === 'allowed')).toHaveLength(1);
    expect(sync.checkCanvasAccess.mock.calls.filter(([, user]) => user === 'revoked')).toHaveLength(1);
    expect(findOne).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('canvas:delta', { delta, userId: 'allowed' });
    expect(emit).toHaveBeenCalledWith('canvas:committed', expect.objectContaining({ canvas: expect.objectContaining({ version: 2 }) }));
  });

  it('does not load the full graph when all authorised sockets support the delta', async () => {
    const { gateway, allowed, to, emit, findOne } = make();
    allowed.data.supportsCanvasDelta = true;
    const delta = { canvasId: 'canvas', baseVersion: 1, version: 2 };

    await gateway.handleCanvasCommitted({ canvasId: 'canvas', userId: 'allowed', delta });

    expect(to).toHaveBeenCalledWith(['allowed-socket']);
    expect(emit).toHaveBeenCalledWith('canvas:delta', { delta, userId: 'allowed' });
    expect(findOne).not.toHaveBeenCalled();
  });

  it('keeps authorised local deltas available if the distributed socket lookup fails', async () => {
    const { gateway, allowed, namespace, to, findOne, fetchSockets } = make();
    allowed.data.supportsCanvasDelta = true;
    fetchSockets.mockRejectedValueOnce(new Error('Redis unavailable'));

    await gateway.handleCanvasCommitted({ canvasId: 'canvas', userId: 'allowed', delta: {
      canvasId: 'canvas', baseVersion: 1, version: 2,
    } });

    expect(namespace.local.to).toHaveBeenCalledWith(['allowed-socket']);
    expect(to).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });

  it('removes only the revoked canvas memberships without blocking an open unrelated canvas', async () => {
    const { gateway, rooms, allowed, revoked, meetingOnly } = make();

    await gateway.handlePermissionRevoked({ canvasId: 'canvas', userId: 'revoked' });

    expect(revoked.data.canvasId).toBeUndefined();
    expect(revoked.data.meetingCanvasIds).toEqual({});
    expect(revoked.emit).toHaveBeenCalledWith('permission:revoked', expect.objectContaining({ canvasId: 'canvas' }));
    expect(meetingOnly.data.canvasId).toBe('other');
    expect(meetingOnly.data.meetingCanvasIds).toEqual({ two: 'other' });
    expect(meetingOnly.emit).not.toHaveBeenCalled();
    expect(meetingOnly.rooms).toEqual(new Set(['canvas:other', 'meeting:two', 'meeting-access:other']));
    expect(rooms.get('meeting-access:canvas')).toEqual(new Set(['allowed-socket']));
    expect(allowed.leave).not.toHaveBeenCalled();
  });

  it('also resolves a root Server containing its default Namespace', () => {
    const { gateway, namespace } = make();
    gateway.server = { adapter: () => {}, sockets: namespace } as any;
    expect((gateway as any).getNamespace()).toBe(namespace);
  });
});
