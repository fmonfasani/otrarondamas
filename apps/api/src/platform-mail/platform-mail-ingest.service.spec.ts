import { PlatformMailIngestService, readNotice } from './platform-mail-ingest.service';
import type { PrismaService } from '../prisma/prisma.service';

const notice = {
  type: 'email.received',
  created_at: '2026-12-29T12:00:00.000Z',
  data: {
    email_id: 'e-1',
    created_at: '2026-12-29T11:59:58.000Z',
    from: 'Ana <ana@cliente.com>',
    to: ['Fede@Equipo.Wapsell.com'],
    cc: ['otra@cliente.com'],
    subject: 'Hola',
  },
};

function fakePrisma(mailboxes: Array<{ id: string }>) {
  return {
    correoPlataformaBuzon: { findMany: jest.fn().mockResolvedValue(mailboxes) },
    correoPlataformaDescarte: { upsert: jest.fn().mockResolvedValue({}) },
    correoPlataformaMensaje: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
}

describe('SSD-MAIL-001 — reading an email.received notice', () => {
  it('keeps the metadata, with bare lower-case addresses', () => {
    expect(readNotice(notice)).toEqual({
      emailId: 'e-1',
      from: 'ana@cliente.com',
      to: ['fede@equipo.wapsell.com'],
      cc: ['otra@cliente.com'],
      subject: 'Hola',
      receivedAt: new Date('2026-12-29T11:59:58.000Z'),
    });
  });

  it('ignores other events and malformed notices', () => {
    expect(readNotice({ type: 'email.sent', data: {} })).toBe('NOT_EMAIL_RECEIVED');
    expect(readNotice({ type: 'email.received', data: { email_id: 'e' } })).toBe('MALFORMED');
    expect(readNotice('texto')).toBe('MALFORMED');
  });
});

describe('SSD-MAIL-001 — keeping a notice', () => {
  it('stores one copy per active mailbox, once per email id (BR-MAIL-003)', async () => {
    const prisma = fakePrisma([{ id: 'b-1' }]);
    const service = new PlatformMailIngestService(prisma as unknown as PrismaService);

    await expect(service.ingest(notice)).resolves.toEqual({ kind: 'STORED', mailboxes: 1 });

    expect(prisma.correoPlataformaBuzon.findMany).toHaveBeenCalledWith({
      where: {
        direccion: { in: ['fede@equipo.wapsell.com', 'otra@cliente.com'] },
        activo: true,
      },
      select: { id: true },
    });
    const { data, skipDuplicates } = prisma.correoPlataformaMensaje.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data).toEqual([
      expect.objectContaining({
        buzonId: 'b-1',
        sentido: 'ENTRANTE',
        estado: 'RECIBIDO',
        proveedorEmailId: 'e-1',
        de: 'ana@cliente.com',
        asunto: 'Hola',
      }),
    ]);
    expect(prisma.correoPlataformaDescarte.upsert).not.toHaveBeenCalled();
  });

  it('keeps only who, to whom and when for an address with no mailbox (D-MAIL-03 A)', async () => {
    const prisma = fakePrisma([]);
    const service = new PlatformMailIngestService(prisma as unknown as PrismaService);

    await expect(service.ingest(notice)).resolves.toEqual({ kind: 'DISCARDED' });

    const args = prisma.correoPlataformaDescarte.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ proveedorEmailId: 'e-1' });
    const kept = Object.keys(args.create).sort();
    expect(kept).toEqual(['de', 'para', 'proveedorEmailId', 'recibidoEn']);
    expect(prisma.correoPlataformaMensaje.createMany).not.toHaveBeenCalled();
  });

  it('stores nothing for an event that is not a received mail', async () => {
    const prisma = fakePrisma([{ id: 'b-1' }]);
    const service = new PlatformMailIngestService(prisma as unknown as PrismaService);

    await expect(service.ingest({ type: 'email.bounced', data: {} })).resolves.toEqual({
      kind: 'IGNORED',
      reason: 'NOT_EMAIL_RECEIVED',
    });
    expect(prisma.correoPlataformaBuzon.findMany).not.toHaveBeenCalled();
  });
});
