import { BadRequestException } from '@nestjs/common';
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
  /** The Owner chose that it goes on with the smaller plan (§36.4). */
  sigueAlBajar?: boolean;
}

const isOpen = (branch: PlanBranch) => branch.estado !== 'INACTIVA';

/** The branches that go on when the plan allows `max`, in order. `branches` come oldest first. */
export function stayingBranches<T extends PlanBranch>(branches: readonly T[], max: number | null) {
  const rank = (branch: T) =>
    branch.principal ? 0 : branch.sigueAlBajar ? 1 : branch.estado === 'ACTIVA' ? 2 : 3;
  // sort() is stable: within each group the oldest go first.
  const order = branches.filter(isOpen).sort((a, b) => rank(a) - rank(b));
  return order.slice(0, max ?? order.length);
}

/**
 * BR-SUC-003 / §36.4 — what changes in the branches when the plan allows `max` (null: no limit).
 * `branches` come oldest first. Over the limit, the main branch goes on, then the ones the Owner
 * chose, then the oldest, and the rest is only looked at; with room again, they come back in the
 * same order. Nothing is deleted and a branch the Owner closed stays closed.
 */
export function branchesForPlan(branches: readonly PlanBranch[], max: number | null) {
  const open = branches.filter(isOpen);
  const keep = new Set(stayingBranches(branches, max).map((branch) => branch.id));
  return {
    toReadOnly: open.filter((b) => b.estado === 'ACTIVA' && !keep.has(b.id)).map((b) => b.id),
    toActive: open.filter((b) => b.estado === 'SOLO_LECTURA' && keep.has(b.id)).map((b) => b.id),
  };
}

/** The branches with what decides which ones go on, oldest first. */
export const planBranches = (db: Pick<BranchDb, 'sucursal'>, businessId: string) =>
  db.sucursal.findMany({
    where: { businessId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      nombre: true,
      principal: true,
      estado: true,
      atiendeTienda: true,
      sigueAlBajar: true,
    },
  });

/**
 * §36.4 — the Owner chooses which branches go on with the plan that starts later. The main one
 * always does, so it is not counted among the chosen ones. Each choice replaces the one before, and
 * with none the oldest go on. Inside the transaction that schedules the plan.
 */
export async function chooseBranches(
  db: Pick<BranchDb, 'sucursal'>,
  businessId: string,
  plan: PlanWapsell,
  chosen: readonly string[],
) {
  const branches = await planBranches(db, businessId);
  const open = branches.filter(isOpen);
  const { nombre, limites } = planInfo(plan);
  const max = limites.locales;
  // With room for all of them there is nothing to choose.
  const ids = new Set(max !== null && open.length > max ? chosen : []);
  for (const branch of open) if (branch.principal) ids.delete(branch.id);
  if ([...ids].some((id) => !open.some((branch) => branch.id === id))) {
    throw new BadRequestException('Una de las sucursales elegidas no existe o está desactivada.');
  }
  if (max !== null && ids.size > max - 1) {
    throw new BadRequestException(
      max === 1
        ? `El plan ${nombre} incluye un solo local: sigue la sucursal principal.`
        : `El plan ${nombre} incluye ${max} locales: la principal y ${max - 1} más.`,
    );
  }
  if (branches.some((branch) => branch.sigueAlBajar)) {
    await db.sucursal.updateMany({
      where: { businessId, sigueAlBajar: true },
      data: { sigueAlBajar: false },
    });
  }
  if (ids.size === 0) return [];
  await db.sucursal.updateMany({
    where: { businessId, id: { in: [...ids] } },
    data: { sigueAlBajar: true },
  });
  return open.filter((branch) => ids.has(branch.id)).map((branch) => branch.nombre);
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
  const branches = await planBranches(db, businessId);
  const { toReadOnly, toActive } = branchesForPlan(branches, planInfo(plan).limites.locales);
  // The choice was for this change: the next one starts without it.
  if (branches.some((branch) => branch.sigueAlBajar)) {
    await db.sucursal.updateMany({
      where: { businessId, sigueAlBajar: true },
      data: { sigueAlBajar: false },
    });
  }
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
