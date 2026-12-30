import type { EmailService } from '../email/email.service';
import type { PrismaService } from '../prisma/prisma.service';
import { SuscripcionSweepService } from './suscripcion-sweep.service';
import type { SuscripcionService } from './suscripcion.service';

/** OR-B4-076 — the hourly sweep: plans chosen for later, and Wapsell's reminders. */
describe('SuscripcionSweepService (OR-B4-076)', () => {
  const now = new Date('2027-02-10T15:00:00Z');
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  function setup(rows: { ending: unknown[]; ended: unknown[] }, sent = true) {
    const findMany = jest.fn(async ({ where }: { where: { hasta: { gt?: Date } } }) =>
      where.hasta.gt ? rows.ending : rows.ended,
    );
    const prisma = {
      gratificacionPlan: { findMany },
      empresa: { findMany: jest.fn(async () => [{ id: 'b1' }, { id: 'b2' }]) },
    };
    const email = { send: jest.fn(async () => sent) };
    const subscriptions = {
      markGratificationNotice: jest.fn(async () => undefined),
      applyPlanChange: jest.fn(async (id: string) => id === 'b1'),
    };
    const sweep = new SuscripcionSweepService(
      prisma as unknown as PrismaService,
      subscriptions as unknown as SuscripcionService,
      email as unknown as EmailService,
    );
    return { sweep, email, subscriptions, findMany };
  }

  const row = (id: string, nombre: string) => ({
    id,
    businessId: `biz-${id}`,
    porcentaje: 100,
    hasta: new Date('2027-02-15T00:00:00Z'),
    Empresa: { nombre },
  });

  it('emails each administrator once, and marks what was told', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'a@wapsell.test, b@wapsell.test';
    const { sweep, email, subscriptions } = setup({
      ending: [row('g1', 'Almacén <Uno>')],
      ended: [row('g2', 'Kiosco')],
    });
    expect(await sweep.gratificationNotices(now)).toBe(2);
    expect(email.send).toHaveBeenCalledTimes(2);
    const html = (email.send.mock.calls[0] as unknown as [string, string, string])[2];
    expect(html).toContain('Almacén &lt;Uno&gt;');
    expect(html).toContain('Vencidas sin renovar');
    expect(subscriptions.markGratificationNotice).toHaveBeenCalledWith(
      'biz-g1',
      'g1',
      'POR_VENCER',
      now,
    );
    expect(subscriptions.markGratificationNotice).toHaveBeenCalledWith(
      'biz-g2',
      'g2',
      'VENCIDA',
      now,
    );
  });

  it('marks nothing when no email could go, or there is nobody to tell', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'a@wapsell.test';
    const failed = setup({ ending: [row('g1', 'Uno')], ended: [] }, false);
    expect(await failed.sweep.gratificationNotices(now)).toBe(0);
    expect(failed.subscriptions.markGratificationNotice).not.toHaveBeenCalled();
    process.env.PLATFORM_ADMIN_EMAILS = '';
    const nobody = setup({ ending: [row('g1', 'Uno')], ended: [] });
    expect(await nobody.sweep.gratificationNotices(now)).toBe(0);
    expect(nobody.email.send).not.toHaveBeenCalled();
  });

  it('applies the plans whose day came, one Business at a time', async () => {
    const { sweep, subscriptions } = setup({ ending: [], ended: [] });
    expect(await sweep.applyPlanChanges(now)).toBe(1);
    expect(subscriptions.applyPlanChange).toHaveBeenCalledTimes(2);
  });
});
