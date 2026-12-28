import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { PrismaService } from '../prisma/prisma.service';
import type { DossierService } from './dossier.service';
import { DossierController } from './dossier.controller';

// SPEC-ORG-001 D-ORG-03 A: approving a dossier writes state, dossier and audit in one
// transaction, and nobody approves their own.
describe('DossierController.approve', () => {
  const owner = { id: 'u-owner', rol: 'OWNER' } as AuthenticatedUser;
  const person = { id: 'u-1', nombre: 'Ana', rol: 'VENDEDOR', estadoLegajo: 'PENDIENTE' };

  function setup(auditFails = false) {
    const tx = {
      usuario: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      legajo: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: {
        create: auditFails
          ? jest.fn().mockRejectedValue(new Error('audit down'))
          : jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      usuario: {
        findFirst: jest.fn().mockResolvedValue(person),
        updateMany: jest.fn(),
      },
      legajo: { updateMany: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((work: (t: typeof tx) => Promise<unknown>) => work(tx)),
    };
    const dossiers = {
      verifyRoleComplete: jest.fn().mockResolvedValue({ completo: true, faltantes: [] }),
    };
    const controller = new DossierController(
      dossiers as unknown as DossierService,
      prisma as unknown as PrismaService,
    );
    return { controller, prisma, tx };
  }

  it('approves inside one transaction: state, dossier and audit', async () => {
    const { controller, prisma, tx } = setup();
    await expect(controller.approve('u-1', 'b-1', owner)).resolves.toEqual({
      aprobado: true,
      faltantes: [],
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.usuario.updateMany).toHaveBeenCalledWith({
      where: { id: 'u-1', businessId: 'b-1' },
      data: { estadoLegajo: 'APROBADO' },
    });
    expect(tx.legajo.updateMany).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accion: 'LEGAJO_APROBADO', usuarioId: 'u-owner' }),
    });
    // Nothing is written outside the transaction.
    expect(prisma.usuario.updateMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('fails as a whole when the audit cannot be written', async () => {
    const { controller } = setup(true);
    await expect(controller.approve('u-1', 'b-1', owner)).rejects.toThrow('audit down');
  });

  it('refuses approving your own dossier before reading anything', async () => {
    const { controller, prisma } = setup();
    await expect(
      controller.approve('u-1', 'b-1', { id: 'u-1', rol: 'ADMIN' } as AuthenticatedUser),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.usuario.findFirst).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
