import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { PlatformAdminGuard, PLATFORM_MFA_MESSAGE } from './platform-admin.guard';

// SPEC-PLT-001 D-PLT-01 A: every platform route needs an allowed email and a session that passed
// the second factor, even while the businesses' MFA is paused.
describe('PlatformAdminGuard', () => {
  const guard = new PlatformAdminGuard();
  const contextFor = (user: unknown) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as unknown as ExecutionContext;
  const admin = { type: 'usuario', email: 'Fede@Wapsell.test', mfa: true };
  let previous: string | undefined;

  beforeEach(() => {
    previous = process.env.PLATFORM_ADMIN_EMAILS;
    process.env.PLATFORM_ADMIN_EMAILS = 'fede@wapsell.test, otra@wapsell.test';
  });
  afterEach(() => {
    process.env.PLATFORM_ADMIN_EMAILS = previous;
    delete process.env.MFA_PAUSED_UNTIL;
  });

  it('lets in an allowed administrator whose session passed MFA', () => {
    expect(guard.canActivate(contextFor(admin))).toBe(true);
  });

  it('refuses an allowed administrator without MFA, even with MFA paused', () => {
    process.env.MFA_PAUSED_UNTIL = new Date(Date.now() + 86_400_000).toISOString();
    expect(() => guard.canActivate(contextFor({ ...admin, mfa: false }))).toThrow(
      new ForbiddenException(PLATFORM_MFA_MESSAGE),
    );
    expect(() => guard.canActivate(contextFor({ ...admin, mfa: undefined }))).toThrow(
      ForbiddenException,
    );
  });

  it('refuses an email outside the list, with or without MFA', () => {
    expect(() =>
      guard.canActivate(contextFor({ ...admin, email: 'alguien@negocio.test' })),
    ).toThrow('No tienes permisos de administración de la plataforma');
  });
});
