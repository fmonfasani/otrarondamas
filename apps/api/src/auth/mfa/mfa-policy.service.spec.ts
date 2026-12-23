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
