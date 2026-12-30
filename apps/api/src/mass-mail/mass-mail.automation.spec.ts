import { jest } from '@jest/globals';
import { MassMailAutomation } from './mass-mail.automation';
import { MassMailDelivery } from './mass-mail.delivery';
import { MassMailService } from './mass-mail.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the calls are read as plain objects
type Loose = (...args: any[]) => any;
type Fn = jest.Mock<Loose>;
const fn = (value?: unknown): Fn => jest.fn<Loose>().mockResolvedValue(value);

const NOW = new Date('2027-01-10T12:00:00Z');
const DAY = 24 * 60 * 60_000;

function prismaMock() {
  const prisma = {
    correoMasivoLista: { findMany: fn([]), findFirst: fn(null), updateMany: fn({ count: 1 }) },
    correoMasivoContacto: { findMany: fn([]) },
    correoMasivoBaja: { findMany: fn([]), findUnique: fn(null) },
    correoMasivoEnvio: {
      findMany: fn([]),
      createMany: fn({ count: 0 }),
      updateMany: fn({ count: 1 }),
      count: fn(0),
      update: fn({}),
    },
    correoMasivoPaso: { findMany: fn([]), findUnique: fn(null) },
    correoMasivoCampana: {
      findMany: fn([]),
      findUnique: fn(null),
      updateMany: fn({ count: 1 }),
      create: fn({}),
    },
    usuario: { findUnique: fn({ businessId: 'b1' }) },
    auditLog: { create: fn({}) },
    $transaction: jest.fn<Loose>(),
  };
  prisma.$transaction.mockImplementation(async (work: Loose) => work(prisma));
  return prisma;
}

describe('SSD-MAIL-001 v0.9 — serie de una lista (D-MAIL-13 A)', () => {
  it('encola un paso solo para quien entró después de activar, sin los dados de baja', async () => {
    const prisma = prismaMock();
    const activadaEn = new Date(NOW.getTime() - 10 * DAY);
    prisma.correoMasivoLista.findMany.mockResolvedValue([
      {
        id: 'l1',
        serieActivadaEn: activadaEn,
        Pasos: [{ id: 'p1', dias: 3, createdAt: activadaEn }],
      },
    ]);
    prisma.correoMasivoEnvio.findMany.mockResolvedValue([{ email: 'ya@x.com' }]);
    prisma.correoMasivoContacto.findMany.mockResolvedValue([
      { email: 'ana@x.com', nombre: 'Ana' },
      { email: 'baja@x.com', nombre: null },
    ]);
    prisma.correoMasivoBaja.findMany.mockResolvedValue([{ email: 'baja@x.com' }]);
    prisma.correoMasivoEnvio.createMany.mockResolvedValue({ count: 1 });

    const done = await new MassMailAutomation(prisma as never).run(NOW);

    expect(done.encolados).toBe(1);
    const where = prisma.correoMasivoContacto.findMany.mock.calls[0][0].where;
    expect(where.listaId).toBe('l1');
    expect(where.createdAt).toEqual({
      gte: activadaEn,
      lte: new Date(NOW.getTime() - 3 * DAY),
    });
    expect(where.NOT).toEqual({ email: { in: ['ya@x.com'] } });
    expect(prisma.correoMasivoEnvio.createMany.mock.calls[0][0].data).toEqual([
      { pasoId: 'p1', email: 'ana@x.com', nombre: 'Ana' },
    ]);
  });

  it('un paso agregado hace poco no le llega a quien entró antes', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoLista.findMany.mockResolvedValue([
      {
        id: 'l1',
        serieActivadaEn: new Date(NOW.getTime() - 30 * DAY),
        Pasos: [{ id: 'p2', dias: 7, createdAt: new Date(NOW.getTime() - DAY) }],
      },
    ]);
    await new MassMailAutomation(prisma as never).run(NOW);
    expect(prisma.correoMasivoContacto.findMany).not.toHaveBeenCalled();
  });
});

describe('SSD-MAIL-001 v0.9 — campaña que se repite (D-MAIL-14 A)', () => {
  it('dos días antes deja un borrador copiado, una sola vez', async () => {
    const prisma = prismaMock();
    const siguienteEn = new Date(NOW.getTime() + DAY);
    prisma.correoMasivoCampana.findMany.mockResolvedValue([
      {
        id: 'c1',
        usuarioId: 'u1',
        listaId: 'l1',
        asunto: 'Novedades',
        html: '<p>Hola</p>',
        repetir: 'SEMANAL',
        siguienteEn,
      },
    ]);
    const done = await new MassMailAutomation(prisma as never).run(NOW);
    expect(done.borradores).toBe(1);
    expect(prisma.correoMasivoCampana.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', siguienteEn },
      data: { siguienteEn: null },
    });
    expect(prisma.correoMasivoCampana.create.mock.calls[0][0].data).toEqual({
      usuarioId: 'u1',
      listaId: 'l1',
      asunto: 'Novedades',
      html: '<p>Hola</p>',
      repetir: 'SEMANAL',
      sugeridaPara: siguienteEn,
    });

    prisma.correoMasivoCampana.updateMany.mockResolvedValue({ count: 0 });
    prisma.correoMasivoCampana.create.mockClear();
    expect((await new MassMailAutomation(prisma as never).run(NOW)).borradores).toBe(0);
    expect(prisma.correoMasivoCampana.create).not.toHaveBeenCalled();
  });
});

describe('SSD-MAIL-001 v0.9 — envío de los correos de la serie', () => {
  const saved = { ...process.env };
  beforeEach(() =>
    Object.assign(process.env, {
      MASS_MAIL_FROM: 'Wapsell <hola@novedades.wapsell.com>',
      MASS_MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(40),
      MASS_MAIL_PUBLIC_URL: 'https://wapsell.com',
    }),
  );
  afterEach(() => {
    process.env = { ...saved };
  });

  it('un correo de la serie sale con el texto del paso', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoEnvio.findMany.mockResolvedValue([
      { id: 'e1', campanaId: null, pasoId: 'p1', email: 'ana@x.com', nombre: null },
    ]);
    prisma.correoMasivoPaso.findUnique.mockResolvedValue({
      asunto: 'Bienvenida',
      html: '<p>Hola {{nombre}}:</p>',
    });
    const resend = { send: fn({ sent: true, messageId: 'r1' }) };
    expect(await new MassMailDelivery(prisma as never, resend as never).sweep(NOW)).toBe(1);
    const mail = resend.send.mock.calls[0][0];
    expect(mail.subject).toBe('Bienvenida');
    expect(mail.html).toContain('<p>Hola:</p>');
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('al pausar la serie, lo que faltaba queda sin enviar', async () => {
    const prisma = prismaMock();
    await new MassMailService(prisma as never).pauseSeries('u1', 'l1');
    expect(prisma.correoMasivoEnvio.updateMany).toHaveBeenCalledWith({
      where: { estado: 'PENDIENTE', Paso: { listaId: 'l1' } },
      data: { estado: 'OMITIDO', error: 'Serie pausada.' },
    });
  });

  it('no se activa una serie sin correos', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoLista.findFirst.mockResolvedValue({ id: 'l1', nombre: 'L' });
    await expect(new MassMailService(prisma as never).activateSeries('u1', 'l1')).rejects.toThrow(
      'Agregá al menos un correo',
    );
    expect(prisma.correoMasivoLista.updateMany).not.toHaveBeenCalled();
  });
});
