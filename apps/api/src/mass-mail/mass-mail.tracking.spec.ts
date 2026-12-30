import { readTrackingEvent } from './mass-mail.rules';
import { MassMailTracking } from './mass-mail.tracking';
import type { PrismaService } from '../prisma/prisma.service';

/** SSD-MAIL-001 v0.11 (D-MAIL-19) — opens and clicks, as Resend reports them. */
describe('readTrackingEvent', () => {
  const now = new Date('2027-01-10T12:00:00Z');

  it('reads an open and a click, and nothing else of the event', () => {
    expect(
      readTrackingEvent(
        {
          type: 'email.opened',
          created_at: '2027-01-10T10:00:00Z',
          data: { email_id: ' abc ', open: { ipAddress: '1.2.3.4' } },
        },
        now,
      ),
    ).toEqual({ tipo: 'APERTURA', emailId: 'abc', at: new Date('2027-01-10T10:00:00Z') });
    expect(
      readTrackingEvent({ type: 'email.clicked', created_at: 'mal', data: { email_id: 'x' } }, now),
    ).toEqual({ tipo: 'CLIC', emailId: 'x', at: now });
  });

  it('ignores the received-mail notice and anything malformed', () => {
    expect(readTrackingEvent({ type: 'email.received', data: { email_id: 'x' } }, now)).toBeNull();
    expect(readTrackingEvent({ type: 'email.opened', data: {} }, now)).toBeNull();
    expect(readTrackingEvent('email.opened', now)).toBeNull();
    expect(readTrackingEvent(null, now)).toBeNull();
  });
});

describe('MassMailTracking', () => {
  const setup = () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = { correoMasivoEnvio: { updateMany } } as unknown as PrismaService;
    return { updateMany, tracking: new MassMailTracking(prisma) };
  };
  const at = '2027-01-10T10:00:00Z';

  it('keeps the first open only', async () => {
    const { updateMany, tracking } = setup();
    await expect(
      tracking.record({ type: 'email.opened', created_at: at, data: { email_id: 'e1' } }),
    ).resolves.toBe(true);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { proveedorEmailId: 'e1', abiertoEn: null },
      data: { abiertoEn: new Date(at) },
    });
  });

  it('a click counts, keeps the first click and also counts as opened', async () => {
    const { updateMany, tracking } = setup();
    await tracking.record({ type: 'email.clicked', created_at: at, data: { email_id: 'e1' } });
    expect(updateMany.mock.calls.map(([arg]) => arg)).toEqual([
      { where: { proveedorEmailId: 'e1', abiertoEn: null }, data: { abiertoEn: new Date(at) } },
      { where: { proveedorEmailId: 'e1' }, data: { clics: { increment: 1 } } },
      { where: { proveedorEmailId: 'e1', clicEn: null }, data: { clicEn: new Date(at) } },
    ]);
  });

  it('leaves other notices to the inbox', async () => {
    const { updateMany, tracking } = setup();
    await expect(
      tracking.record({ type: 'email.received', data: { email_id: 'e1' } }),
    ).resolves.toBe(false);
    expect(updateMany).not.toHaveBeenCalled();
  });
});
