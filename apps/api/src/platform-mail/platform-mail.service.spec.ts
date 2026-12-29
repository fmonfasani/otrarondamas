import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PlatformMailService, foldThreads } from './platform-mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ResendProvider } from '../email/providers/resend.provider';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 12, minute));

function row(id: string, hiloId: string, minute: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    buzonId: 'b-1',
    hiloId,
    asunto: `Asunto ${id}`,
    de: 'ana@cliente.com',
    para: ['fede@equipo.wapsell.com'],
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
    expect(threads[0].para).toEqual(['fede@equipo.wapsell.com']);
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

function fakeResend(sent = true) {
  return { send: jest.fn().mockResolvedValue({ sent, messageId: sent ? 'r-1' : '' }) };
}

function makeService(prisma: object, resend: object = fakeResend()) {
  return new PlatformMailService(
    prisma as unknown as PrismaService,
    resend as unknown as ResendProvider,
  );
}

describe('SSD-MAIL-001 — only the owner reads a mailbox (D-MAIL-07 A)', () => {
  it('reads every mail through the mailbox owner', async () => {
    const prisma = fakePrisma();
    const service = makeService(prisma);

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
    const service = makeService(prisma);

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
    const service = makeService(fakePrisma());
    const opening = service.createMailbox('u-1', 'fede');
    await expect(opening).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('opens it on that domain, for the one who asks, and audits it', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'Equipo.Wapsell.com';
    const prisma = fakePrisma();
    const service = makeService(prisma);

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

  it('opens it on the domain chosen among the configured ones (Owner 2026-12-29)', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'business.wapsell.com, Wapsell.com';
    const prisma = fakePrisma();
    const service = makeService(prisma);

    await service.createMailbox('u-1', 'admin', 'WAPSELL.com');

    const { data } = prisma.correoPlataformaBuzon.create.mock.calls[0][0];
    expect(data.direccion).toBe('admin@wapsell.com');
  });

  it('uses the first domain when none is chosen, and refuses one outside the list', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'business.wapsell.com,wapsell.com';
    const prisma = fakePrisma();
    const service = makeService(prisma);

    await service.createMailbox('u-1', 'fede');
    const { data } = prisma.correoPlataformaBuzon.create.mock.calls[0][0];
    expect(data.direccion).toBe('fede@business.wapsell.com');
    const outside = service.createMailbox('u-1', 'fede', 'gmail.com');
    await expect(outside).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses odd characters and an address that exists', async () => {
    process.env.PLATFORM_MAIL_DOMAIN = 'equipo.wapsell.com';
    const prisma = fakePrisma();
    const service = makeService(prisma);

    await expect(service.createMailbox('u-1', 'fe de')).rejects.toBeInstanceOf(ConflictException);
    prisma.correoPlataformaBuzon.findUnique.mockResolvedValue({ id: 'b-1' });
    await expect(service.createMailbox('u-1', 'fede')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('SSD-MAIL-001 — answering (D-MAIL-04 A)', () => {
  const answered = {
    buzonId: 'b-1',
    hiloId: 'h-1',
    sentido: 'ENTRANTE',
    de: 'ana@cliente.com',
    para: ['fede@equipo.wapsell.com', 'otro@cliente.com'],
    cc: ['jefa@cliente.com'],
    asunto: 'Factura',
    messageIdHeader: 'm1@cliente.com',
    referencias: '<m0@cliente.com>',
    Buzon: { direccion: 'fede@equipo.wapsell.com' },
  };

  function withMail() {
    const prisma = fakePrisma();
    prisma.correoPlataformaMensaje.findFirst.mockResolvedValue(answered);
    const create = jest.fn().mockResolvedValue({ id: 's-1' });
    return { ...prisma, correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, create } };
  }

  it('answers the sender in the thread, from the mailbox, with the threading headers', async () => {
    const prisma = withMail();
    const resend = fakeResend();
    const service = makeService(prisma, resend);

    const sending = service.reply('u-1', 'm-1', { cuerpo: 'Gracias' });
    await expect(sending).resolves.toEqual({ id: 's-1' });

    expect(resend.send.mock.calls[0][0]).toMatchObject({
      from: 'fede@equipo.wapsell.com',
      to: 'ana@cliente.com',
      cc: [],
      subject: 'Re: Factura',
      text: 'Gracias',
      headers: {
        'In-Reply-To': '<m1@cliente.com>',
        References: '<m0@cliente.com> <m1@cliente.com>',
      },
    });
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data).toMatchObject({
      sentido: 'SALIENTE',
      hiloId: 'h-1',
      proveedorEmailId: 'r-1',
    });
  });

  it('to everyone: the others in copy, never the mailbox itself', async () => {
    const prisma = withMail();
    const resend = fakeResend();
    await makeService(prisma, resend).reply('u-1', 'm-1', { cuerpo: 'Hola', todos: true });
    expect(resend.send.mock.calls[0][0].cc).toEqual(['otro@cliente.com', 'jefa@cliente.com']);
  });

  it('keeps nothing when Resend does not send it', async () => {
    const prisma = withMail();
    const sending = makeService(prisma, fakeResend(false)).reply('u-1', 'm-1', { cuerpo: 'Hola' });
    await expect(sending).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.correoPlataformaMensaje.create).not.toHaveBeenCalled();
  });

  it('sends the editor format, cleaned, with its plain text and blind copies', async () => {
    const prisma = withMail();
    const resend = fakeResend();
    await makeService(prisma, resend).reply('u-1', 'm-1', {
      html: '<p><strong>Gracias</strong><script>x()</script></p>',
      cco: ['Socio@Cliente.com'],
    });
    const sent = resend.send.mock.calls[0][0];
    expect(sent.html).toContain('<p><strong>Gracias</strong></p>');
    expect(sent.html).not.toContain('script');
    expect(sent.text).toBe('Gracias');
    expect(sent.bcc).toEqual(['socio@cliente.com']);
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data).toMatchObject({
      html: '<p><strong>Gracias</strong></p>',
      texto: 'Gracias',
      cco: ['socio@cliente.com'],
    });
  });

  it('refuses an empty editor and too many recipients', async () => {
    const prisma = withMail();
    const service = makeService(prisma);
    await expect(service.reply('u-1', 'm-1', { html: '<p> </p>' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const many = Array.from({ length: 20 }, (_, i) => `c${i}@cliente.com`);
    await expect(service.reply('u-1', 'm-1', { cuerpo: 'Hola', cco: many })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('only from a mailbox of the one who writes', async () => {
    const prisma = fakePrisma();
    const service = makeService(prisma);
    const sending = service.reply('u-otro', 'm-1', { cuerpo: 'Hola' });
    await expect(sending).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.correoPlataformaMensaje.findFirst.mock.calls[0][0].where).toEqual({
      id: 'm-1',
      Buzon: { usuarioId: 'u-otro', activo: true },
    });
  });
});

describe('SSD-MAIL-001 v0.4 — signature and folders', () => {
  it('keeps a cleaned signature on a mailbox of the one who writes, and audits it', async () => {
    const prisma = fakePrisma();
    const update = jest.fn().mockImplementation(({ data }) => ({ id: 'b-1', ...data }));
    const findFirst = jest.fn().mockResolvedValue({ id: 'b-1' });
    const buzon = { ...prisma.correoPlataformaBuzon, findFirst, update };
    const service = makeService({ ...prisma, correoPlataformaBuzon: buzon });
    await service.updateSignature('u-1', 'b-1', '<p>Fede<img src="https://x.test/a.png"></p>');
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'b-1', usuarioId: 'u-1' });
    expect(update.mock.calls[0][0].data).toEqual({ firma: '<p>Fede</p>' });
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe(
      'PLATFORM_MAIL_SIGNATURE_UPDATE',
    );
    await service.updateSignature('u-1', 'b-1', '<p></p>');
    expect(update.mock.calls[1][0].data).toEqual({ firma: null });
  });

  it("refuses someone else's mailbox", async () => {
    const prisma = fakePrisma();
    const buzon = { ...prisma.correoPlataformaBuzon, findFirst: jest.fn().mockResolvedValue(null) };
    const service = makeService({ ...prisma, correoPlataformaBuzon: buzon });
    await expect(service.updateSignature('u-otro', 'b-1', '<p>x</p>')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('shows what came in under Recibidos and what went out under Enviados', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = { ...fakePrisma(), correoPlataformaMensaje: { findMany } };
    const service = makeService(prisma);
    await service.inbox('u-1', { carpeta: 'enviados' });
    await service.inbox('u-1', { carpeta: 'recibidos' });
    await service.inbox('u-1', {});
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      Buzon: { usuarioId: 'u-1' },
      sentido: 'SALIENTE',
    });
    expect(findMany.mock.calls[1][0].where.sentido).toBe('ENTRANTE');
    expect(findMany.mock.calls[2][0].where.sentido).toBeUndefined();
  });
});
