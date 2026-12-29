import { jest } from '@jest/globals';
import { MassMailDelivery } from './mass-mail.delivery';
import { MassMailService } from './mass-mail.service';
import { unsubscribeUrl } from './mass-mail.rules';

const SECRET = 'x'.repeat(40);
const ENV = {
  MASS_MAIL_FROM: 'Wapsell <hola@novedades.wapsell.com>',
  MASS_MAIL_UNSUBSCRIBE_SECRET: SECRET,
  MASS_MAIL_PUBLIC_URL: 'https://wapsell.com',
  MASS_MAIL_DAILY_MAX: '3',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the calls are read as plain objects
type Loose = (...args: any[]) => any;
type Fn = jest.Mock<Loose>;
const fn = (value?: unknown): Fn => jest.fn<Loose>().mockResolvedValue(value);

function prismaMock() {
  return {
    correoMasivoCampana: {
      findMany: fn([]),
      findUnique: fn({ asunto: 'Hola {{nombre}}', html: '<p>Hola {{nombre}}</p>' }),
      updateMany: fn({ count: 1 }),
    },
    correoMasivoEnvio: {
      updateMany: fn({ count: 1 }),
      count: fn(0),
      findMany: fn([]),
      update: fn({}),
    },
    correoMasivoBaja: { findUnique: fn(null), upsert: fn({}) },
  };
}

describe('SSD-MAIL-001 v0.8 — envío lento de campañas', () => {
  const saved = { ...process.env };
  beforeEach(() => Object.assign(process.env, ENV));
  afterEach(() => {
    process.env = { ...saved };
  });

  it('manda pocos por vuelta, con el nombre, el pie y los encabezados de baja', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoEnvio.findMany.mockResolvedValue([
      { id: 'e1', campanaId: 'c1', email: 'ana@x.com', nombre: 'Ana' },
    ]);
    const resend = { send: fn({ sent: true, messageId: 'r1' }) };
    const delivery = new MassMailDelivery(prisma as never, resend as never);

    expect(await delivery.sweep(new Date())).toBe(1);

    expect(prisma.correoMasivoEnvio.findMany.mock.calls[0][0]).toMatchObject({ take: 3 });
    const mail = resend.send.mock.calls[0][0];
    expect(mail.from).toBe(ENV.MASS_MAIL_FROM);
    expect(mail.subject).toBe('Hola Ana');
    expect(mail.html).toContain('Hola Ana');
    expect(mail.html).toContain('Darme de baja');
    const url = unsubscribeUrl('https://wapsell.com', 'ana@x.com', SECRET);
    expect(mail.headers['List-Unsubscribe']).toBe(`<${url}>`);
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(prisma.correoMasivoEnvio.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estado: 'ENVIADO' }) }),
    );
  });

  it('no pasa el tope diario', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoEnvio.count.mockResolvedValue(3);
    const resend = { send: fn() };
    const delivery = new MassMailDelivery(prisma as never, resend as never);
    expect(await delivery.sweep(new Date())).toBe(0);
    expect(prisma.correoMasivoEnvio.findMany).not.toHaveBeenCalled();
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('no manda a quien se dio de baja', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoEnvio.findMany.mockResolvedValue([
      { id: 'e1', campanaId: 'c1', email: 'ana@x.com', nombre: null },
    ]);
    prisma.correoMasivoBaja.findUnique.mockResolvedValue({ id: 'b1' });
    const resend = { send: fn() };
    const delivery = new MassMailDelivery(prisma as never, resend as never);
    expect(await delivery.sweep(new Date())).toBe(0);
    expect(resend.send).not.toHaveBeenCalled();
    expect(prisma.correoMasivoEnvio.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estado: 'OMITIDO' }) }),
    );
  });

  it('sin remitente configurado no manda nada', async () => {
    delete process.env.MASS_MAIL_FROM;
    const prisma = prismaMock();
    const resend = { send: fn() };
    expect(await new MassMailDelivery(prisma as never, resend as never).sweep(new Date())).toBe(0);
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('un correo tomado por otra vuelta no sale dos veces', async () => {
    const prisma = prismaMock();
    prisma.correoMasivoEnvio.findMany.mockResolvedValue([
      { id: 'e1', campanaId: 'c1', email: 'ana@x.com', nombre: null },
    ]);
    prisma.correoMasivoEnvio.updateMany.mockResolvedValue({ count: 0 });
    const resend = { send: fn() };
    expect(await new MassMailDelivery(prisma as never, resend as never).sweep(new Date())).toBe(0);
    expect(resend.send).not.toHaveBeenCalled();
  });
});

describe('SSD-MAIL-001 v0.8 — baja de un clic', () => {
  const saved = { ...process.env };
  beforeEach(() => Object.assign(process.env, ENV));
  afterEach(() => {
    process.env = { ...saved };
  });

  it('con el enlace firmado guarda la baja y saca lo pendiente', async () => {
    const prisma = prismaMock();
    const service = new MassMailService(prisma as never);
    const url = new URL(unsubscribeUrl('https://wapsell.com', 'ana@x.com', SECRET));
    await service.unsubscribe(url.searchParams.get('e') ?? '', url.searchParams.get('t') ?? '');
    expect(prisma.correoMasivoBaja.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'ana@x.com' } }),
    );
    expect(prisma.correoMasivoEnvio.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'ana@x.com', estado: 'PENDIENTE' } }),
    );
  });

  it('con un enlace inventado no da de baja a nadie', async () => {
    const prisma = prismaMock();
    const service = new MassMailService(prisma as never);
    const e = Buffer.from('ana@x.com').toString('base64url');
    await expect(service.unsubscribe(e, 'a'.repeat(43))).rejects.toThrow('no es válido');
    expect(prisma.correoMasivoBaja.upsert).not.toHaveBeenCalled();
  });
});
