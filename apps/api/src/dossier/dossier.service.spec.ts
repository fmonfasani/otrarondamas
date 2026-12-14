import { DossierService } from './dossier.service';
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
