import type { PrismaService } from '../../prisma/prisma.service';
import { MfaPolicyService } from './mfa-policy.service';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

/** An Owner with the second factor turned on. */
function ownerPolicy() {
  return new MfaPolicyService({
    mfaFactor: { findUnique: jest.fn(async () => ({ confirmedAt: new Date(NOW) })) },
    usuario: { findUnique: jest.fn(async () => ({ email: 'owner@example.com', rol: 'OWNER' })) },
    membership: { count: jest.fn(async () => 1) },
  } as unknown as PrismaService);
}

/** A Wapsell platform administrator, with or without the second factor turned on. */
function adminPolicy(withFactor: boolean) {
  return new MfaPolicyService({
    mfaFactor: {
      findUnique: jest.fn(async () => (withFactor ? { confirmedAt: new Date(NOW) } : null)),
    },
    usuario: { findUnique: jest.fn(async () => ({ email: 'Admin@Wapsell.com', rol: 'VENDEDOR' })) },
    membership: { count: jest.fn(async () => 0) },
  } as unknown as PrismaService);
}

describe('MfaPolicyService testing pause', () => {
  const previous = process.env.MFA_PAUSED_UNTIL;
  afterEach(() => {
    if (previous === undefined) delete process.env.MFA_PAUSED_UNTIL;
    else process.env.MFA_PAUSED_UNTIL = previous;
  });

  it('asks for the second factor when there is no pause', async () => {
    delete process.env.MFA_PAUSED_UNTIL;
    expect(await ownerPolicy().requiresMfa('u1', NOW)).toBe(true);
  });

  it('does not ask during the pause, and asks again as soon as it ends', async () => {
    process.env.MFA_PAUSED_UNTIL = new Date(NOW + DAY).toISOString();
    const policy = ownerPolicy();
    expect(await policy.requiresMfa('u1', NOW)).toBe(false);
    expect(await policy.requiresMfa('u1', NOW + DAY)).toBe(true);
  });

  it('keeps the role requirement, so nobody can delete their factor during the pause', async () => {
    process.env.MFA_PAUSED_UNTIL = new Date(NOW + DAY).toISOString();
    expect(await ownerPolicy().requiredByRole('u1')).toBe(true);
  });

  describe('platform administrators (D-PLT-01 A)', () => {
    const previousAdmins = process.env.PLATFORM_ADMIN_EMAILS;
    beforeEach(() => {
      process.env.PLATFORM_ADMIN_EMAILS = 'otro@wapsell.com, admin@wapsell.com';
      process.env.MFA_PAUSED_UNTIL = new Date(NOW + DAY).toISOString();
    });
    afterEach(() => {
      if (previousAdmins === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
      else process.env.PLATFORM_ADMIN_EMAILS = previousAdmins;
    });

    it('still asks an administrator who turned the factor on, so the platform opens', async () => {
      expect(await adminPolicy(true).requiresMfa('a1', NOW)).toBe(true);
    });

    it('lets an administrator without a factor sign in as before (they turn it on from Mi cuenta)', async () => {
      expect(await adminPolicy(false).requiresMfa('a1', NOW)).toBe(false);
    });

    it('asks again once they turn it on (forget clears the answer)', async () => {
      const factor = { confirmedAt: null as Date | null };
      const policy = new MfaPolicyService({
        mfaFactor: { findUnique: jest.fn(async () => factor) },
        usuario: {
          findUnique: jest.fn(async () => ({ email: 'admin@wapsell.com', rol: 'VENDEDOR' })),
        },
        membership: { count: jest.fn(async () => 0) },
      } as unknown as PrismaService);
      expect(await policy.requiresMfa('a1', NOW)).toBe(false);
      factor.confirmedAt = new Date(NOW);
      policy.forget('a1');
      expect(await policy.requiresMfa('a1', NOW)).toBe(true);
    });

    it('does not change anything for an Owner of a Business with a factor', async () => {
      expect(await ownerPolicy().requiresMfa('u1', NOW)).toBe(false);
    });

    it('does not ask an email outside the list', async () => {
      process.env.PLATFORM_ADMIN_EMAILS = 'otro@wapsell.com';
      expect(await adminPolicy(true).requiresMfa('a1', NOW)).toBe(false);
    });
  });

  it.each([
    ['empty', ''],
    ['unreadable', 'siempre'],
    ['past', new Date(NOW - DAY).toISOString()],
    ['too far away', new Date(NOW + 46 * DAY).toISOString()],
  ])('ignores a value that is %s', async (_name, value) => {
    process.env.MFA_PAUSED_UNTIL = value;
    expect(await ownerPolicy().requiresMfa('u1', NOW)).toBe(true);
  });
});
