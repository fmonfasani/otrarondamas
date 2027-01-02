import type { PlanWapsell } from '@prisma/client';

/**
 * D-PLT-03 (Owner 2026-12-26): the four Wapsell plans. Each one has more locales and more
 * services than the one before. Prices are pesos a month, IVA included; Holding is «a consultar».
 * A null limit means the plan does not cap it (Holding agrees it with each customer).
 *
 * «Locales» counts the active branches (`Sucursal`, SSD-SUC-001): branches.service.ts applies it, and
 * branch-plan.ts when the plan changes. The others are applied in plan-limits.ts and the AI quotas.
 */
export interface PlanLimits {
  locales: number | null;
  equipo: number | null;
  productosPublicados: number | null;
  gruposChat: number | null;
  /** OR-B4-069: requests of a logo or a cover (OR-B4-070) drawn with AI, each calendar month. */
  logosIA: number | null;
  /** SSD-CAT-FOTO-001 D-FOTO-06: adjustments of product photos suggested by AI, each calendar month. */
  ajustesFotoIA: number | null;
}

export interface PlanInfo {
  id: PlanWapsell;
  nombre: string;
  /** Pesos a month, IVA included. Null: a consultar. */
  precioMensual: number | null;
  limites: PlanLimits;
  /** What this plan adds to the one before, in plain words. */
  suma: string[];
}

export const PLANES: readonly PlanInfo[] = [
  {
    id: 'NEGOCIO',
    nombre: 'Negocio',
    precioMensual: 39_000,
    limites: {
      locales: 1,
      equipo: 2,
      productosPublicados: 300,
      gruposChat: 3,
      logosIA: 3,
      ajustesFotoIA: 30,
    },
    suma: [
      'Tienda online',
      'Chat con clientes',
      'Pedidos',
      'Catálogo base',
      'Cobros con Mercado Pago',
    ],
  },
  {
    id: 'CADENA',
    nombre: 'Cadena',
    precioMensual: 89_000,
    limites: {
      locales: 3,
      equipo: 5,
      productosPublicados: 2_000,
      gruposChat: 6,
      logosIA: 10,
      ajustesFotoIA: 150,
    },
    suma: ['Envíos y repartidores', 'Mensajes programados', 'Encuestas', 'Reportes'],
  },
  {
    id: 'FRANQUICIA',
    nombre: 'Franquicia',
    precioMensual: 499_000,
    limites: {
      locales: 10,
      equipo: 15,
      productosPublicados: null,
      gruposChat: 10,
      logosIA: 30,
      ajustesFotoIA: 500,
    },
    suma: ['Roles a medida', 'Stock por local', 'Campañas por email'],
  },
  {
    id: 'HOLDING',
    nombre: 'Holding',
    precioMensual: null,
    limites: {
      locales: null,
      equipo: null,
      productosPublicados: null,
      gruposChat: null,
      logosIA: null,
      ajustesFotoIA: null,
    },
    suma: ['Soporte dedicado', 'Integraciones'],
  },
];

const BY_ID = new Map(PLANES.map((p) => [p.id, p]));

/** Whether `value` names a plan. */
export const isPlan = (value: unknown): value is PlanWapsell =>
  typeof value === 'string' && BY_ID.has(value as PlanWapsell);

/** The plan's prices and limits; an unknown value reads as the smallest plan. */
export const planInfo = (plan: PlanWapsell | string | null | undefined): PlanInfo =>
  BY_ID.get(plan as PlanWapsell) ?? PLANES[0];

/** What the Business and the platform show: the plan, since when, its price and limits. */
export const planSummary = (plan: PlanWapsell, desde: Date) => ({
  ...planInfo(plan),
  desde,
});
