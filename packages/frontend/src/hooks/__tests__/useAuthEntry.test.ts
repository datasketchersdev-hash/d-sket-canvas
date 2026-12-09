import { describe, expect, it } from 'vitest';
import { safeAuthReturnPath } from '../useAuthEntry';

describe('authentication return destination', () => {
  it.each(['/invite/abc', '/canvas/id?panel=meeting#note', '/?from=invite'])('keeps %s', (path) => {
    expect(safeAuthReturnPath(path)).toBe(path);
  });

  it.each(['https://example.invalid/x', '//example.invalid', '/\\example.invalid', '/auth/login', '/test/../auth/callback/google', 'javascript:alert(1)'])(
    'rejects unsafe destination %s',
    (path) => expect(safeAuthReturnPath(path)).toBeNull(),
  );
});
