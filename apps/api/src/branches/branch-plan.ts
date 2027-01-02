import type { EstadoSucursal, PlanWapsell } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { planInfo } from '../negocio/planes';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

/** The scoped client or a transaction. */
export type BranchDb = Pick<
  ReturnType<CompanyScopedPrismaService['forCompany']>,
  'empresa' | 'sucursal' | 'auditLog'
>;

interface PlanBranch {
  id: string;
  principal: boolean;
  estado: EstadoSucursal;
}

/**
 * BR-SUC-003 / §36.4 — what changes in the branches when the plan allows `max` (null: no limit).
 * `branches` come oldest first. Over the limit, the main branch and the oldest ones go on and the
 * rest is only looked at; with room again, they come back in the same order. Nothing is deleted and
 * a branch the Owner closed stays closed.
 */
export function branchesForPlan(branches: readonly PlanBranch[], max: number | null) {
  const open = branches.filter((branch) => branch.estado !== 'INACTIVA');
  const order = [
    ...open.filter((branch) => branch.principal),
    ...open.filter((branch) => !branch.principal && branch.estado === 'ACTIVA'),
    ...open.filter((branch) => !branch.principal && branch.estado === 'SOLO_LECTURA'),
  ];
  const keep = new Set(order.slice(0, max ?? order.length).map((branch) => branch.id));
  return {
    toReadOnly: open.filter((b) => b.estado === 'ACTIVA' && !keep.has(b.id)).map((b) => b.id),
    toActive: open.filter((b) => b.estado === 'SOLO_LECTURA' && keep.has(b.id)).map((b) => b.id),
  };
}

/**
 * Applies the plan to the branches, inside the transaction that changes the plan (it already holds
 * the business's row, so no branch is created meanwhile).
 */
export async function fitBranchesToPlan(
  db: BranchDb,
  businessId: string,
  plan: PlanWapsell,
  userId: string | null,
) {
  const branches = await db.sucursal.findMany({
    where: { businessId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, principal: true, estado: true, atiendeTienda: true },
  });
  const { toReadOnly, toActive } = branchesForPlan(branches, planInfo(plan).limites.locales);
  if (toReadOnly.length === 0 && toActive.length === 0) return;
  // The online store goes on: it passes to the main branch before its own stops operating.
  const store = branches.find((branch) => branch.atiendeTienda);
  if (store && toReadOnly.includes(store.id)) {
    await db.sucursal.updateMany({
      where: { businessId, id: store.id },
      data: { atiendeTienda: false },
    });
    await db.sucursal.updateMany({
      where: { businessId, principal: true },
      data: { atiendeTienda: true },
    });
  }
  for (const [ids, estado] of [
    [toReadOnly, 'SOLO_LECTURA'],
    [toActive, 'ACTIVA'],
  ] as const) {
    if (ids.length === 0) continue;
    await db.sucursal.updateMany({ where: { businessId, id: { in: ids } }, data: { estado } });
    for (const id of ids) {
      await recordAudit(db, businessId, userId, {
        accion: estado === 'ACTIVA' ? 'SUCURSAL_ACTIVADA' : 'SUCURSAL_SOLO_LECTURA',
        entidad: 'Sucursal',
        entidadId: id,
        despues: { estado, plan },
      });
    }
  }
}
