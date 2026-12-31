/** D-PLT-03 (Owner 2026-12-26): the Wapsell plans, as the API sends them (src/negocio/planes.ts). */

export type PlanId = 'NEGOCIO' | 'CADENA' | 'FRANQUICIA' | 'HOLDING';

export type PlanInfo = {
  id: PlanId;
  nombre: string;
  /** Pesos a month, IVA included. Null: a consultar. */
  precioMensual: number | null;
  limites: { locales: number | null; equipo: number | null; productosPublicados: number | null; gruposChat: number | null; logosIA: number | null; ajustesFotoIA: number | null };
  /** What this plan adds to the one before. */
  suma: string[];
};

export type BusinessPlan = PlanInfo & { desde: string };

const NAMES: Record<PlanId, string> = { NEGOCIO: 'Negocio', CADENA: 'Cadena', FRANQUICIA: 'Franquicia', HOLDING: 'Holding' };

/** «Franquicia» for FRANQUICIA; the id itself if it is not a plan. */
export const planName = (id: string) => NAMES[id as PlanId] ?? id;

/** «$499.000 por mes» or «A consultar». */
export function planPrice(plan: Pick<PlanInfo, 'precioMensual'>) {
  if (plan.precioMensual === null) return 'A consultar';
  return `$${plan.precioMensual.toLocaleString('es-AR')} por mes`;
}

const count = (value: number | null, one: string, many: string, none: string) =>
  value === null ? none : `${value.toLocaleString('es-AR')} ${value === 1 ? one : many}`;

/** The limits in plain words, in the order the plans grow. */
export function planLimits(plan: Pick<PlanInfo, 'limites'>) {
  const l = plan.limites;
  return [
    count(l.locales, 'local', 'locales', 'Locales sin límite'),
    count(l.equipo, 'persona en el equipo', 'personas en el equipo', 'Equipo a medida'),
    count(l.productosPublicados, 'producto publicado', 'productos publicados', 'Productos sin límite'),
    count(l.gruposChat, 'grupo de chat', 'grupos de chat', 'Grupos de chat a medida'),
    count(l.logosIA, 'pedido de logo o portada con IA por mes', 'pedidos de logo o portada con IA por mes', 'Logos y portadas con IA a medida'),
    count(l.ajustesFotoIA, 'ajuste de foto con IA por mes', 'ajustes de fotos con IA por mes', 'Ajustes de fotos con IA a medida'),
  ];
}
