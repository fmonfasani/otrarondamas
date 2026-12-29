import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PlatformMailService, foldThreads } from './platform-mail.service';
import type { PrismaService } from '../prisma/prisma.service';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 12, minute));

function row(id: string, hiloId: string, minute: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    buzonId: 'b-1',
    hiloId,
    asunto: `Asunto ${id}`,
    de: 'ana@cliente.com',
    recibidoEn: at(minute),
    leidoEn: null as Date | null,
    sentido: 'ENTRANTE',
    estado: 'LISTO',
    _count: { Adjuntos: 0 },
    ...extra,
  };
}

describe('SSD-MAIL-001 — inbox threads', () => {
  it('folds the newest mails into threads, newest thread first', () => {
    const threads = foldThreads([
      row('m3', 'h1', 30),
      row('m2', 'h2', 20, { _count: { Adjuntos: 2 } }),
      row('m1', 'h1', 10, { leidoEn: at(11) }),
    ]);
    expect(threads.map((t) => [t.hiloId, t.mensajeId, t.cantidad, t.noLeidos])).toEqual([
      ['h1', 'm3', 2, 1],
      ['h2', 'm2', 1, 1],
    ]);
    expect(threads[1].conAdjuntos).toBe(true);
  });

  it('never counts a sent mail as unread', () => {
    const [thread] = foldThreads([row('m1', 'h1', 10, { sentido: 'SALIENTE' })]);
    expect(thread.noLeidos).toBe(0);
  });
});

function fakePrisma() {
  return {
    correoPlataformaBuzon: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => ({ id: 'b-9', ...data })),
    },
    correoPlataformaMensaje: { findFirst: jest.fn().mockResolvedValue(null) },
    correoPlataformaAdjunto: { findFirst: jest.fn().mockResolvedValue(null) },
    usuario: { findUnique: jest.fn().mockResolvedValue({ businessId: 'w' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
}

describe('SSD-MAIL-001 — only the owner reads a mailbox (D-MAIL-07 A)', () => {
  it('reads every mail through the mailbox owner', async () => {
    const prisma = fakePrisma();
    const service = new PlatformMailService(prisma as unknown as PrismaService);

    await expect(service.thread('u-otro', 'm-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.correoPlataformaMensaje.findFirst).toHaveBeenCalledWith({
      where: { id: 'm-1', Buzon: { usuarioId: 'u-otro' } },
      select: { id: true, buzonId: true, hiloId: true },
    });
    const archiving = service.update('u-otro', 'm-1', { archivado: true });
    await expect(archiving).rejects.toBeInstanceOf(NotFoundException);
  });

  it("refuses an attachment of someone else's mail", async () => {
    const prisma = fakePrisma();
    const service = new PlatformMailService(prisma as unknown as PrismaService);

    await expect(service.attachment('u-otro', 'a-1')).rejects.toBeInstanceOf(NotFoundException);
    const { where } = prisma.correoPlataformaAdjunto.findFirst.mock.calls[0][0];
    expect(where).toEqual({ id: 'a-1', Mensaje: { Buzon: { usuarioId: 'u-otro' } } });
  });
});

describe('SSD-MAIL-001 — opening a mailbox', () => {
  const previous = process.env.PLATFORM_MAIL_DOMAIN;
  afterEach(() => {
    if (previous === undefined) delete process.env.PLATFORM_MAIL_DOMAIN;
    else process.env.PLATFORM_MAIL_DOMAIN = previous;
  });

  it('needs the receiving domain to be configured', async () => {
    delete process.env.PLATFORM_MAIL_DOMAIN;
    const service = new PlatformMailService(fakePrisma() as unknown as PrismaService);
    const opening = service.createMailbox('u-1', 'fede');
    await expect(opening).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('opens it on that domain, for the one who asks, and audits it', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'Equipo.Wapsell.com';
    const prisma = fakePrisma();
    const service = new PlatformMailService(prisma as unknown as PrismaService);

    await service.createMailbox('u-1', ' Fede ');

    expect(prisma.correoPlataformaBuzon.create.mock.calls[0][0].data).toEqual({
      direccion: 'fede@equipo.wapsell.com',
      usuarioId: 'u-1',
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      businessId: 'w',
      usuarioId: 'u-1',
      accion: 'PLATFORM_MAIL_MAILBOX_CREATE',
    });
  });

  it('refuses odd characters and an address that exists', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'equipo.wapsell.com';
    const prisma = fakePrisma();
    const service = new PlatformMailService(prisma as unknown as PrismaService);

    await expect(service.createMailbox('u-1', 'fe de')).rejects.toBeInstanceOf(ConflictException);
    prisma.correoPlataformaBuzon.findUnique.mockResolvedValue({ id: 'b-1' });
    await expect(service.createMailbox('u-1', 'fede')).rejects.toBeInstanceOf(ConflictException);
  });
});
