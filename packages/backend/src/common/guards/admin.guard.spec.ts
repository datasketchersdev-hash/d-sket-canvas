import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdminGuard } from './admin.guard';

const adminId = 'c8000000-0000-4000-8000-000000000001';
const otherId = 'c8000000-0000-4000-8000-000000000002';

function context(user?: { id: string; email?: string }): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => ({ user }) }) } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  it('denies administrators by default, including addresses on the old allowlist', () => {
    const guard = new AdminGuard(new ConfigService({ ADMIN_EMAILS: 'fixture@example.invalid' }));
    expect(() => guard.canActivate(context({ id: adminId, email: 'fixture@example.invalid' }))).toThrow(ForbiddenException);
  });

  it('grants access only to an authenticated allowlisted account UUID', () => {
    const guard = new AdminGuard(new ConfigService({ ADMIN_USER_IDS: `invalid, ${adminId.toUpperCase()}` }));
    expect(guard.canActivate(context({ id: adminId }))).toBe(true);
    expect(() => guard.canActivate(context({ id: otherId }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context())).toThrow(ForbiddenException);
  });
});
