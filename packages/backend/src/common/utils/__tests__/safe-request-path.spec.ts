import { safeRequestPath } from '../safe-request-path';

describe('safeRequestPath', () => {
  it.each([
    ['/api/v1/auth/google/callback?code=fixture-code', '/api/v1/auth/google/callback'],
    ['/api/v1/share/fixture-token/verify', '/api/v1/share/[redacted]'],
    ['/api/v1/shared/fixture-token', '/api/v1/shared/[redacted]'],
    ['/api/v1/invitations/fixture-token/accept', '/api/v1/invitations/[redacted]'],
    ['/embed/fixture-token', '/embed/[redacted]'],
    ['/api/v1/beta/campaigns/fixture-code/disable', '/api/v1/beta/campaigns/[redacted]'],
    ['/api/v1/health/ready', '/api/v1/health/ready'],
  ])('uses a safe target for diagnostic logging', (path, expected) => {
    expect(safeRequestPath(path)).toBe(expected);
  });
});
