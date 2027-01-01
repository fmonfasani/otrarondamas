import { ConflictException } from '@nestjs/common';
import type { PlanWapsell } from '@prisma/client';
import { planInfo, type PlanLimits } from './planes';

/** Only what the checks read, so the system, scoped and transaction clients all fit. */
type PlanReader = {
  empresa: {
    findUnique(args: {
      where: { id: string };
      select: { plan: true };
    }): PromiseLike<{ plan: PlanWapsell } | null>;
  };
};
type ProductCounter = {
  producto: {
    count(args: { where: { businessId: string; publicado: true } }): PromiseLike<number>;
  };
};

const WHAT: Record<keyof PlanLimits, (n: number) => string> = {
  locales: (n) => (n === 1 ? '1 local' : `hasta ${n} locales`),
  equipo: (n) => (n === 1 ? '1 persona en el equipo' : `hasta ${n} personas en el equipo`),
  productosPublicados: (n) => `hasta ${n.toLocaleString('es-AR')} productos publicados`,
  gruposChat: (n) => (n === 1 ? '1 grupo de chat' : `hasta ${n} grupos de chat`),
  logosIA: (n) => `hasta ${n} pedidos de logo o portada con IA por mes`,
  ajustesFotoIA: (n) => `hasta ${n} ajustes de fotos con IA por mes`,
};

/** «Tu plan Negocio incluye hasta 3 grupos de chat. …» */
export function planLimitMessage(planName: string, limit: keyof PlanLimits, max: number) {
  return `Tu plan ${planName} incluye ${WHAT[limit](max)}. Para sumar más, pedí un cambio de plan desde Pedidos a Wapsell.`;
}

/**
 * D-PLT-03 — refuses `adding` more of `limit` when they don't fit in the Business's plan. `used` is
 * how many it has now, counted by the caller in the same transaction. A plan without that limit
 * (null) always allows it.
 */
export async function assertWithinPlan(
  db: PlanReader,
  businessId: string,
  limit: keyof PlanLimits,
  used: number,
  adding = 1,
) {
  const business = await db.empresa.findUnique({
    where: { id: businessId },
    select: { plan: true },
  });
  const plan = planInfo(business?.plan);
  const max = plan.limites[limit];
  if (max === null || used + adding <= max) return;
  const room = Math.max(0, max - used);
  const left = adding > 1 && room > 0 ? ` Te queda lugar para ${room}.` : '';
  throw new ConflictException(planLimitMessage(plan.nombre, limit, max) + left);
}

/** D-PLT-03 — `adding` more published products must fit in the plan. */
export async function assertCanPublish(
  db: PlanReader & ProductCounter,
  businessId: string,
  adding = 1,
) {
  if (adding <= 0) return;
  const used = await db.producto.count({ where: { businessId, publicado: true } });
  await assertWithinPlan(db, businessId, 'productosPublicados', used, adding);
}
