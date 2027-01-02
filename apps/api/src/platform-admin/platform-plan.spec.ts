import { NotFoundException } from '@nestjs/common';
import { PlatformAdminService } from './platform-admin.service';

/** D-PLT-03 — Wapsell changes a Business's plan; the internal Business has none to change. */
describe('PlatformAdminService.changePlan', () => {
  const since = new Date('2026-12-01T00:00:00Z');

  function service(row: { interno: boolean; plan: string; planDesde: Date } | null) {
    const tx = {
      empresa: {
        update: jest.fn(async ({ data }) => ({ plan: data.plan, planDesde: data.planDesde })),
      },
      auditLog: { create: jest.fn(async () => ({})) },
      // SSD-SUC-001: the branches are fitted to the new plan in the same transaction.
      sucursal: { findMany: jest.fn(async () => []) },
    };
    const prisma = {
      empresa: { findUnique: jest.fn(async () => row) },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const subscriptions = { platformPlanChanged: jest.fn(async () => undefined) };
    const platform = new PlatformAdminService(
      prisma as never,
      {} as never,
      {} as never,
      subscriptions as never,
    );
    return { platform, prisma, tx, subscriptions };
  }

  it('refuses the internal Wapsell Business and an unknown one', async () => {
    for (const row of [{ interno: true, plan: 'NEGOCIO', planDesde: since }, null]) {
      const { platform, tx } = service(row);
      await expect(platform.changePlan('b1', 'HOLDING', 'u1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(tx.empresa.update).not.toHaveBeenCalled();
    }
  });

  it('writes nothing when the Business already has that plan', async () => {
    const { platform, prisma } = service({ interno: false, plan: 'CADENA', planDesde: since });
    await expect(platform.changePlan('b1', 'CADENA', 'u1')).resolves.toMatchObject({
      id: 'CADENA',
      desde: since,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('changes it and leaves the before and after in the Business’s audit log', async () => {
    const { platform, tx } = service({ interno: false, plan: 'NEGOCIO', planDesde: since });
    await expect(platform.changePlan('b1', 'FRANQUICIA', 'u1')).resolves.toMatchObject({
      id: 'FRANQUICIA',
      precioMensual: 499_000,
    });
    expect(tx.sucursal.findMany).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'b1',
        usuarioId: 'u1',
        accion: 'PLATFORM_PLAN_CAMBIADO',
        valoresAnteriores: { plan: 'NEGOCIO' },
        valoresPosteriores: { plan: 'FRANQUICIA' },
      }),
    });
  });
});
