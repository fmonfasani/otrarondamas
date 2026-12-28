import { DossierService, dossierFileKind } from './dossier.service';
import type { PrismaService } from '../prisma/prisma.service';

// The first visit to Mi legajo asks for the dossier and its state at once: both requests find no
// dossier and both create it; the second create hits the unique usuarioId/clienteId.
describe('DossierService — first access from two requests at once', () => {
  const uniqueViolation = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const dossier = { id: 'l-1', usuarioId: 'u-1', clienteId: null, DocumentoLegajo: [] };

  function service(create: jest.Mock) {
    const prisma = {
      legajo: {
        findUnique: jest.fn().mockResolvedValue(null),
        findUniqueOrThrow: jest.fn().mockResolvedValue(dossier),
        create,
      },
      usuario: { findUniqueOrThrow: jest.fn().mockResolvedValue({ businessId: 'e-1' }) },
      cliente: { findUniqueOrThrow: jest.fn().mockResolvedValue({ businessId: 'e-1' }) },
    };
    return { prisma, dossiers: new DossierService(prisma as unknown as PrismaService) };
  }

  it('returns the dossier the other request just created instead of failing', async () => {
    const { prisma, dossiers } = service(jest.fn().mockRejectedValue(uniqueViolation));
    await expect(dossiers.getOrCreateForUser('u-1')).resolves.toBe(dossier);
    expect(prisma.legajo.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { usuarioId: 'u-1' },
      include: { DocumentoLegajo: true },
    });
  });

  it('does the same for a wholesale customer', async () => {
    const { prisma, dossiers } = service(jest.fn().mockRejectedValue(uniqueViolation));
    await expect(dossiers.getOrCreateForCustomer('c-1')).resolves.toBe(dossier);
    expect(prisma.legajo.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { clienteId: 'c-1' },
      include: { DocumentoLegajo: true },
    });
  });

  it('still fails on any other error', async () => {
    const { dossiers } = service(jest.fn().mockRejectedValue(new Error('connection lost')));
    await expect(dossiers.getOrCreateForUser('u-1')).rejects.toThrow('connection lost');
  });
});

// D-ORG-01 A: a dossier document is what its bytes say, not what the browser or its name says.
describe('dossierFileKind', () => {
  it('reads PDF, JPG and PNG from their first bytes', () => {
    expect(dossierFileKind(Buffer.from('%PDF-1.7\n...'))).toBe('pdf');
    expect(dossierFileKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe('jpg');
    expect(
      dossierFileKind(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])),
    ).toBe('png');
  });

  it('refuses anything else, however it is named', () => {
    expect(dossierFileKind(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(dossierFileKind(Buffer.from('PK\x03\x04'))).toBeNull();
    expect(dossierFileKind(Buffer.alloc(0))).toBeNull();
  });
});

describe('DossierService.uploadDocument — file type', () => {
  it('refuses a page sent as a PDF before reading or writing anything', async () => {
    const prisma = { legajo: { findUnique: jest.fn() }, documentoLegajo: { findFirst: jest.fn() } };
    const dossiers = new DossierService(prisma as unknown as PrismaService, {} as never);
    await expect(
      dossiers.uploadDocument('l-1', { tipo: 'DNI', vencimiento: '2027-12-31' } as never, {
        buffer: Buffer.from('<html></html>'),
        originalname: 'dni.pdf',
        mimetype: 'application/pdf',
      }),
    ).rejects.toThrow('Formato de archivo no permitido');
    expect(prisma.legajo.findUnique).not.toHaveBeenCalled();
  });

  it('refuses an upload with no file', async () => {
    const prisma = { legajo: { findUnique: jest.fn() } };
    const dossiers = new DossierService(prisma as unknown as PrismaService, {} as never);
    await expect(
      dossiers.uploadDocument(
        'l-1',
        { tipo: 'DNI', vencimiento: '2027-12-31' } as never,
        undefined as never,
      ),
    ).rejects.toThrow('Formato de archivo no permitido');
  });
});

// D-ORG-02 A: an expired document does not count to approve a dossier.
describe('DossierService.verifyRoleComplete — expired documents', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  function service(vencimientoCuil: string) {
    const dossier = {
      id: 'l-1',
      dni: '30111222',
      telefono: '1144445555',
      direccion: 'Calle 1',
      DocumentoLegajo: [
        { tipo: 'ANTECEDENTES_PENALES', vencimiento: new Date('2027-06-30T00:00:00Z') },
        { tipo: 'CONSTANCIA_CUIL', vencimiento: new Date(vencimientoCuil) },
      ],
    };
    const prisma = { legajo: { findUnique: jest.fn().mockResolvedValue(dossier) } };
    return new DossierService(prisma as unknown as PrismaService, {} as never);
  }

  it('counts a document that is still valid', async () => {
    await expect(
      service('2027-01-31T00:00:00Z').verifyRoleComplete('u-1', 'VENDEDOR', now),
    ).resolves.toEqual({ completo: true, faltantes: [] });
  });

  it('asks to renew a document that already expired', async () => {
    await expect(
      service('2026-12-01T00:00:00Z').verifyRoleComplete('u-1', 'VENDEDOR', now),
    ).resolves.toEqual({ completo: false, faltantes: ['documento:CONSTANCIA_CUIL:vencido'] });
  });
});
