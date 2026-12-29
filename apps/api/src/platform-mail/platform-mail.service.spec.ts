import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PlatformMailService, UNDO_SECONDS, foldThreads, sendAt } from './platform-mail.service';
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

describe('SSD-MAIL-001 — answering (D-MAIL-04 A), sent after the seconds to undo it', () => {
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
    const create = jest.fn().mockImplementation(({ data }) => ({
      id: 's-1',
      estado: data.estado,
      programadoPara: data.programadoPara,
    }));
    return { ...prisma, correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, create } };
  }

  it('keeps the answer in the thread, from the mailbox, to go out in a few seconds', async () => {
    const prisma = withMail();
    const resend = fakeResend();
    const before = Date.now();

    const saved = await makeService(prisma, resend).reply('u-1', 'm-1', { cuerpo: 'Gracias' });

    expect(saved.estado).toBe('PROGRAMADO');
    const wait = (saved.programadoPara as Date).getTime() - before;
    expect(wait).toBeGreaterThanOrEqual(UNDO_SECONDS * 1000);
    expect(wait).toBeLessThan(UNDO_SECONDS * 1000 + 2000);
    expect(resend.send).not.toHaveBeenCalled();
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data).toMatchObject({
      sentido: 'SALIENTE',
      estado: 'PROGRAMADO',
      hiloId: 'h-1',
      de: 'fede@equipo.wapsell.com',
      para: ['ana@cliente.com'],
      cc: [],
      asunto: 'Re: Factura',
      texto: 'Gracias',
      inReplyTo: 'm1@cliente.com',
      referencias: '<m0@cliente.com> <m1@cliente.com>',
    });
    expect(prisma.correoPlataformaMensaje.findFirst.mock.calls[0][0].where).toEqual({
      id: 'm-1',
      Buzon: { usuarioId: 'u-1', activo: true },
      estado: { in: ['RECIBIDO', 'LISTO', 'ERROR'] },
    });
  });

  it('to everyone: the others in copy, never the mailbox itself', async () => {
    const prisma = withMail();
    await makeService(prisma).reply('u-1', 'm-1', { cuerpo: 'Hola', todos: true });
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data.cc).toEqual([
      'otro@cliente.com',
      'jefa@cliente.com',
    ]);
  });

  it('keeps the editor format cleaned, with its plain text and blind copies', async () => {
    const prisma = withMail();
    await makeService(prisma).reply('u-1', 'm-1', {
      html: '<p><strong>Gracias</strong><script>x()</script></p>',
      cco: ['Socio@Cliente.com'],
    });
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data).toMatchObject({
      html: '<p><strong>Gracias</strong></p>',
      texto: 'Gracias',
      cco: ['socio@cliente.com'],
    });
  });

  it('refuses to send an empty editor or too many recipients', async () => {
    const service = makeService(withMail());
    await expect(service.reply('u-1', 'm-1', { html: '<p> </p>' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const many = Array.from({ length: 20 }, (_, i) => `c${i}@cliente.com`);
    await expect(service.reply('u-1', 'm-1', { cuerpo: 'Hola', cco: many })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('keeps a draft as it is, even empty, and audits it', async () => {
    const prisma = withMail();
    const saved = await makeService(prisma).reply('u-1', 'm-1', {
      html: '<p></p>',
      modo: 'borrador',
    });
    expect(saved).toMatchObject({ estado: 'BORRADOR', programadoPara: null });
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe('PLATFORM_MAIL_DRAFT_SAVE');
  });

  it('schedules it for the time chosen, and audits it', async () => {
    const prisma = withMail();
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const saved = await makeService(prisma).reply('u-1', 'm-1', {
      cuerpo: 'Hola',
      modo: 'programar',
      enviarEn: at,
    });
    expect(saved).toMatchObject({ estado: 'PROGRAMADO', programadoPara: new Date(at) });
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe('PLATFORM_MAIL_SCHEDULE');
  });

  it('only from a mailbox of the one who writes', async () => {
    const prisma = fakePrisma();
    const sending = makeService(prisma).reply('u-otro', 'm-1', { cuerpo: 'Hola' });
    await expect(sending).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('SSD-MAIL-001 v0.5 — when a mail goes out', () => {
  const now = new Date(Date.UTC(2026, 11, 29, 12, 0));

  it('sent: after the seconds to undo it; draft: never by itself', () => {
    expect(sendAt({}, now)).toEqual(new Date(now.getTime() + UNDO_SECONDS * 1000));
    expect(sendAt({ modo: 'borrador' }, now)).toBeNull();
  });

  it('scheduled: at least a minute ahead and at most a year', () => {
    const inAnHour = new Date(now.getTime() + 3_600_000);
    expect(sendAt({ modo: 'programar', enviarEn: inAnHour.toISOString() }, now)).toEqual(inAnHour);
    for (const enviarEn of [undefined, 'mañana', new Date(now.getTime() + 30_000).toISOString()]) {
      expect(() => sendAt({ modo: 'programar', enviarEn }, now)).toThrow(BadRequestException);
    }
    const tooFar = new Date(now.getTime() + 366 * 86_400_000).toISOString();
    expect(() => sendAt({ modo: 'programar', enviarEn: tooFar }, now)).toThrow(BadRequestException);
  });
});

describe('SSD-MAIL-001 v0.5 — new mail, drafts and undo', () => {
  function withMailbox() {
    const prisma = fakePrisma();
    const findFirst = jest
      .fn()
      .mockResolvedValue({ id: 'b-1', direccion: 'fede@equipo.wapsell.com' });
    const create = jest.fn().mockImplementation(({ data }) => ({ id: 'n-1', ...data }));
    return {
      ...prisma,
      correoPlataformaBuzon: { ...prisma.correoPlataformaBuzon, findFirst },
      correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, create },
    };
  }

  it('a new mail needs someone to send it to; a draft does not', async () => {
    const prisma = withMailbox();
    const service = makeService(prisma);
    await expect(service.compose('u-1', 'b-1', { cuerpo: 'Hola' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await service.compose('u-1', 'b-1', { cuerpo: 'Hola', modo: 'borrador' });
    expect(prisma.correoPlataformaMensaje.create.mock.calls[0][0].data).toMatchObject({
      estado: 'BORRADOR',
      para: [],
      asunto: '',
    });
  });

  it('undo: back to Borradores only while it is waiting, and audited', async () => {
    const prisma = fakePrisma();
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const service = makeService({
      ...prisma,
      correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, updateMany },
    });
    await expect(service.cancel('u-1', 'n-1')).resolves.toMatchObject({ estado: 'BORRADOR' });
    expect(updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'n-1', estado: 'PROGRAMADO', Buzon: { usuarioId: 'u-1' } },
      data: { estado: 'BORRADOR', programadoPara: null },
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe('PLATFORM_MAIL_SEND_CANCEL');
    await expect(service.cancel('u-1', 'n-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('changing a draft first stops it, then keeps it as asked', async () => {
    const prisma = fakePrisma();
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const update = jest.fn().mockImplementation(({ data }) => ({ id: 'n-1', ...data }));
    const service = makeService({
      ...prisma,
      correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, updateMany, update },
    });
    await service.updateDraft('u-1', 'n-1', { para: 'Ana@Cliente.com', cuerpo: 'Listo' });
    expect(updateMany.mock.calls[0][0].where).toMatchObject({
      id: 'n-1',
      estado: { in: ['BORRADOR', 'PROGRAMADO'] },
      Buzon: { usuarioId: 'u-1', activo: true },
    });
    expect(update.mock.calls[0][0].data).toMatchObject({
      estado: 'PROGRAMADO',
      para: ['ana@cliente.com'],
      texto: 'Listo',
      errorMensaje: null,
    });
  });

  it('a draft that already went (or is not yours) cannot be changed', async () => {
    const prisma = fakePrisma();
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const service = makeService({
      ...prisma,
      correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, updateMany },
    });
    await expect(service.updateDraft('u-otro', 'n-1', { cuerpo: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('only drafts can be thrown away, with their files', async () => {
    const prisma = fakePrisma();
    const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
    const files = jest.fn().mockResolvedValue({ count: 2 });
    const tx = {
      ...prisma,
      correoPlataformaMensaje: { ...prisma.correoPlataformaMensaje, deleteMany },
      correoPlataformaAdjunto: { ...prisma.correoPlataformaAdjunto, deleteMany: files },
    };
    const service = makeService({ ...tx, $transaction: (fn: (t: object) => unknown) => fn(tx) });
    await service.deleteDraft('u-1', 'n-1');
    const draft = { id: 'n-1', estado: 'BORRADOR', Buzon: { usuarioId: 'u-1' } };
    expect(deleteMany.mock.calls[0][0].where).toEqual(draft);
    expect(files.mock.calls[0][0].where).toEqual({ mensajeId: 'n-1', Mensaje: draft });
  });

  it('a draft of someone else, or already sent, is not deleted', async () => {
    const prisma = fakePrisma();
    const tx = {
      ...prisma,
      correoPlataformaMensaje: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      correoPlataformaAdjunto: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const service = makeService({ ...tx, $transaction: (fn: (t: object) => unknown) => fn(tx) });
    await expect(service.deleteDraft('u-1', 'n-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('SSD-MAIL-001 v0.5 — the sweep that sends', () => {
  const now = new Date(Date.UTC(2026, 11, 29, 12, 0));
  const waiting = {
    de: 'fede@equipo.wapsell.com',
    para: ['ana@cliente.com'],
    cc: ['jefa@cliente.com'],
    cco: ['socio@cliente.com'],
    asunto: 'Re: Factura',
    html: '<p>Gracias</p>',
    texto: 'Gracias',
    inReplyTo: 'm1@cliente.com',
    referencias: '<m0@cliente.com> <m1@cliente.com>',
    Buzon: { usuarioId: 'u-1', activo: true },
    Adjuntos: [] as { nombre: string; tipo: string; ruta: string | null }[],
  };

  function sweepPrisma(claimed = 1, mail: object = waiting) {
    const prisma = fakePrisma();
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: claimed });
    const findMany = jest.fn().mockResolvedValue([{ id: 'n-1' }]);
    const findUnique = jest.fn().mockResolvedValue(mail);
    const update = jest.fn().mockResolvedValue({});
    return {
      ...prisma,
      correoPlataformaMensaje: { updateMany, findMany, findUnique, update },
    };
  }

  it('takes each due mail before sending it, and sends it as it was written', async () => {
    const prisma = sweepPrisma();
    const resend = fakeResend();
    await expect(makeService(prisma, resend).sendDue(now)).resolves.toBe(1);

    const [stuck, take] = prisma.correoPlataformaMensaje.updateMany.mock.calls;
    expect(stuck[0].where.estado).toBe('ENVIANDO');
    expect(take[0]).toEqual({
      where: { id: 'n-1', estado: 'PROGRAMADO', programadoPara: { lte: now } },
      data: { estado: 'ENVIANDO' },
    });
    expect(resend.send.mock.calls[0][0]).toMatchObject({
      from: 'fede@equipo.wapsell.com',
      to: 'ana@cliente.com',
      cc: ['jefa@cliente.com'],
      bcc: ['socio@cliente.com'],
      subject: 'Re: Factura',
      text: 'Gracias',
      headers: {
        'In-Reply-To': '<m1@cliente.com>',
        References: '<m0@cliente.com> <m1@cliente.com>',
      },
    });
    expect(prisma.correoPlataformaMensaje.update.mock.calls[0][0].data).toMatchObject({
      estado: 'LISTO',
      proveedorEmailId: 'r-1',
      programadoPara: null,
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      accion: 'PLATFORM_MAIL_SEND',
      usuarioId: 'u-1',
      entidadId: 'n-1',
    });
  });

  it('does not send one that was undone in the meantime', async () => {
    const prisma = sweepPrisma(0);
    const resend = fakeResend();
    await expect(makeService(prisma, resend).sendDue(now)).resolves.toBe(0);
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('gives it back as a draft, with the reason, when Resend does not send it', async () => {
    const prisma = sweepPrisma();
    await expect(makeService(prisma, fakeResend(false)).sendDue(now)).resolves.toBe(0);
    expect(prisma.correoPlataformaMensaje.update.mock.calls[0][0].data).toMatchObject({
      estado: 'BORRADOR',
      errorMensaje: expect.stringMatching(/No se pudo enviar/),
    });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not send from a mailbox that was turned off', async () => {
    const prisma = sweepPrisma(1, { ...waiting, Buzon: { usuarioId: 'u-1', activo: false } });
    const resend = fakeResend();
    await makeService(prisma, resend).sendDue(now);
    expect(resend.send).not.toHaveBeenCalled();
    expect(prisma.correoPlataformaMensaje.update.mock.calls[0][0].data.estado).toBe('BORRADOR');
  });

  it('sends the files kept with it', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'correo-'));
    process.env.PLATFORM_MAIL_STORAGE_DIR = dir;
    try {
      await fs.mkdir(path.join(dir, 'n-1'));
      await fs.writeFile(path.join(dir, 'n-1', 'a-1'), 'hola');
      const file = { nombre: 'café.pdf', tipo: 'application/pdf', ruta: 'n-1/a-1' };
      const prisma = sweepPrisma(1, { ...waiting, Adjuntos: [file] });
      const resend = fakeResend();
      await expect(makeService(prisma, resend).sendDue(now)).resolves.toBe(1);
      expect(resend.send.mock.calls[0][0].attachments).toEqual([
        { filename: 'café.pdf', content: Buffer.from('hola'), contentType: 'application/pdf' },
      ]);
    } finally {
      delete process.env.PLATFORM_MAIL_STORAGE_DIR;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('does not send it without a file it should carry', async () => {
    const file = { nombre: 'a.pdf', tipo: 'application/pdf', ruta: 'n-1/falta' };
    const prisma = sweepPrisma(1, { ...waiting, Adjuntos: [file] });
    const resend = fakeResend();
    await expect(makeService(prisma, resend).sendDue(now)).resolves.toBe(0);
    expect(resend.send).not.toHaveBeenCalled();
    expect(prisma.correoPlataformaMensaje.update.mock.calls[0][0].data).toMatchObject({
      estado: 'BORRADOR',
      errorMensaje: expect.stringMatching(/adjunto/),
    });
  });
});

describe('SSD-MAIL-001 v0.6 — files of a draft, and forwarding', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'correo-'));
    process.env.PLATFORM_MAIL_STORAGE_DIR = dir;
  });
  afterEach(async () => {
    delete process.env.PLATFORM_MAIL_STORAGE_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  const upload = (name: string, text = 'contenido') => ({
    originalname: Buffer.from(name, 'utf8').toString('latin1'),
    mimetype: 'application/pdf',
    buffer: Buffer.from(text),
  });

  function draftPrisma(draft: object | null = { Adjuntos: [] }) {
    const prisma = fakePrisma();
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    return {
      ...prisma,
      correoPlataformaMensaje: { findFirst: jest.fn().mockResolvedValue(draft) },
      correoPlataformaAdjunto: { ...prisma.correoPlataformaAdjunto, createMany },
    };
  }

  it('keeps each file under the draft, with its name and SHA-256', async () => {
    const prisma = draftPrisma();
    const result = await makeService(prisma).addFiles('u-1', 'n-1', [upload('café.pdf')]);
    expect(prisma.correoPlataformaMensaje.findFirst.mock.calls[0][0].where).toEqual({
      id: 'n-1',
      sentido: 'SALIENTE',
      estado: 'BORRADOR',
      Buzon: { usuarioId: 'u-1' },
    });
    const [row] = prisma.correoPlataformaAdjunto.createMany.mock.calls[0][0].data;
    expect(row).toMatchObject({ mensajeId: 'n-1', nombre: 'café.pdf', tamano: 9 });
    expect(row.ruta).toBe(`n-1/${row.id}`);
    expect(row.sha256).toHaveLength(64);
    await expect(fs.readFile(path.join(dir, row.ruta), 'utf8')).resolves.toBe('contenido');
    expect(result.adjuntos).toEqual([{ id: row.id, nombre: 'café.pdf', tamano: 9 }]);
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe('PLATFORM_MAIL_ATTACH');
  });

  it('refuses programs, too many files and too much weight', async () => {
    const service = makeService(draftPrisma());
    await expect(service.addFiles('u-1', 'n-1', [upload('x.exe')])).rejects.toThrow(/programas/);
    const full = makeService(draftPrisma({ Adjuntos: Array(10).fill({ tamano: 1 }) }));
    await expect(full.addFiles('u-1', 'n-1', [upload('a.pdf')])).rejects.toThrow(/10 archivos/);
    const heavy = makeService(draftPrisma({ Adjuntos: [{ tamano: 20 * 1024 * 1024 }] }));
    await expect(heavy.addFiles('u-1', 'n-1', [upload('a.pdf')])).rejects.toThrow(/20 MB/);
  });

  it("only on the administrator's own drafts, and only with a folder for files", async () => {
    const service = makeService(draftPrisma(null));
    await expect(service.addFiles('u-1', 'n-1', [upload('a.pdf')])).rejects.toBeInstanceOf(
      NotFoundException,
    );
    delete process.env.PLATFORM_MAIL_STORAGE_DIR;
    await expect(
      makeService(draftPrisma()).addFiles('u-1', 'n-1', [upload('a.pdf')]),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("takes a file out only of the owner's draft", async () => {
    const prisma = fakePrisma();
    const service = makeService(prisma);
    await expect(service.removeFile('u-1', 'n-1', 'a-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.correoPlataformaAdjunto.findFirst.mock.calls[0][0].where).toEqual({
      id: 'a-1',
      mensajeId: 'n-1',
      Mensaje: { sentido: 'SALIENTE', estado: 'BORRADOR', Buzon: { usuarioId: 'u-1' } },
    });
  });

  it('lets a kept draft go only when it is complete', async () => {
    const prisma = fakePrisma();
    const findFirst = jest
      .fn()
      .mockResolvedValue({ para: [], cc: [], cco: null, html: '<p>x</p>' });
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const service = makeService({ ...prisma, correoPlataformaMensaje: { findFirst, updateMany } });
    await expect(service.release('u-1', 'n-1', { modo: 'enviar' })).rejects.toThrow(/para quién/);
    findFirst.mockResolvedValue({ para: ['ana@cliente.com'], cc: [], cco: null, html: '<p>x</p>' });
    const saved = await service.release('u-1', 'n-1', { modo: 'enviar' });
    expect(saved.estado).toBe('PROGRAMADO');
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: 'n-1', estado: 'BORRADOR' });
  });

  it('forwards as a new draft with who sent it, the mail and its files', async () => {
    await fs.mkdir(path.join(dir, 'm-1'));
    await fs.writeFile(path.join(dir, 'm-1', 'f-1'), 'factura');
    const prisma = fakePrisma();
    const original = {
      buzonId: 'b-1',
      de: 'ana@cliente.com',
      para: ['fede@equipo.wapsell.com'],
      cc: [],
      asunto: 'Factura <marzo>',
      html: '<p>Te mando la factura</p>',
      texto: 'Te mando la factura',
      recibidoEn: new Date(Date.UTC(2026, 11, 29, 15, 0)),
      Buzon: { direccion: 'fede@equipo.wapsell.com', firma: null },
      Adjuntos: [
        { nombre: 'factura.pdf', tipo: 'application/pdf', tamano: 7, ruta: 'm-1/f-1' },
        { nombre: 'virus.exe', tipo: 'application/x-msdownload', tamano: 7, ruta: 'm-1/f-2' },
      ],
    };
    const create = jest.fn().mockImplementation(({ data }) => ({ id: 'n-9', ...data }));
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      ...prisma,
      correoPlataformaMensaje: { findFirst: jest.fn().mockResolvedValue(original), create },
      correoPlataformaAdjunto: { createMany },
    });
    await expect(service.forward('u-1', 'm-1')).resolves.toEqual({ id: 'n-9', omitidos: 1 });
    const { data } = create.mock.calls[0][0];
    expect(data).toMatchObject({
      estado: 'BORRADOR',
      asunto: 'RV: Factura <marzo>',
      para: [],
      inReplyTo: null,
      de: 'fede@equipo.wapsell.com',
    });
    expect(data.hiloId).not.toBe(original.buzonId);
    expect(data.html).toContain('Mensaje reenviado');
    expect(data.html).toContain('Asunto: Factura &lt;marzo&gt;');
    expect(data.html).toContain('Te mando la factura');
    const [copy] = createMany.mock.calls[0][0].data;
    expect(copy).toMatchObject({ mensajeId: 'n-9', nombre: 'factura.pdf', tamano: 7 });
    await expect(fs.readFile(path.join(dir, copy.ruta), 'utf8')).resolves.toBe('factura');
    const actions = prisma.auditLog.create.mock.calls.map((c) => c[0].data.accion);
    expect(actions).toEqual(['PLATFORM_MAIL_DRAFT_SAVE', 'PLATFORM_MAIL_FORWARD']);
  });

  it('does not forward a mail of someone else', async () => {
    await expect(makeService(fakePrisma()).forward('u-1', 'm-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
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
    expect(findMany.mock.calls[2][0].where.estado).toEqual({ in: ['RECIBIDO', 'LISTO', 'ERROR'] });
  });

  it('lists drafts and waiting mails one by one, even from an archived thread', async () => {
    const findMany = jest.fn().mockResolvedValue([
      row('d1', 'h1', 30, {
        sentido: 'SALIENTE',
        estado: 'BORRADOR',
        errorMensaje: 'No se pudo',
      }),
      row('d2', 'h1', 20, { sentido: 'SALIENTE', estado: 'BORRADOR' }),
    ]);
    const prisma = { ...fakePrisma(), correoPlataformaMensaje: { findMany } };
    const service = makeService(prisma);
    const drafts = await service.inbox('u-1', { carpeta: 'borradores' });
    expect(drafts.map((d) => [d.mensajeId, d.cantidad, d.errorMensaje])).toEqual([
      ['d1', 1, 'No se pudo'],
      ['d2', 1, null],
    ]);
    expect(findMany.mock.calls[0][0].where.estado).toBe('BORRADOR');
    expect(findMany.mock.calls[0][0].where).not.toHaveProperty('archivadoEn');
    await service.inbox('u-1', { carpeta: 'programados' });
    expect(findMany.mock.calls[1][0].where.estado).toEqual({ in: ['PROGRAMADO', 'ENVIANDO'] });
  });
});
