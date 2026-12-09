import { describe, expect, it } from 'vitest';
import { requiresUserInteraction, tryAutoMerge } from '../conflict-resolver';
import type { Conflict, Operation } from '@/types/collaboration';

const op = (id: string, data: Record<string, unknown>, timestamp = 1): Operation => ({
  id,
  type: 'node:update',
  target: 'node-1',
  data,
  userId: `${id}-user`,
  timestamp,
  version: 1,
});

const contentConflict = (
  localData: Record<string, unknown>,
  remoteData: Record<string, unknown>,
): Conflict => ({
  id: 'conflict-1',
  type: 'content',
  localOperation: op('local', localData, 10),
  remoteOperation: op('remote', remoteData, 9),
  affectedNodeId: 'node-1',
});

describe('conflict-resolver', () => {
  it('auto-merges overlapping fields when both operations wrote the same value', () => {
    const result = tryAutoMerge(contentConflict(
      { text: '# Notes', color: 'blue' },
      { text: '# Notes', width: 320 },
    ));

    expect(result).toEqual({
      merged: true,
      operation: expect.objectContaining({
        data: {
          text: '# Notes',
          width: 320,
          color: 'blue',
        },
        timestamp: 10,
      }),
    });
  });

  it('does not require a dialog for identical overlapping fields', () => {
    expect(
      requiresUserInteraction(contentConflict(
        { text: '- [x] Done' },
        { text: '- [x] Done' },
      )),
    ).toBe(false);
  });

  it('keeps divergent markdown text as a manual conflict', () => {
    const conflict = contentConflict(
      { text: '# Local edit' },
      { text: '# Remote edit' },
    );

    expect(tryAutoMerge(conflict)).toEqual({ merged: false });
    expect(requiresUserInteraction(conflict)).toBe(true);
  });
});
