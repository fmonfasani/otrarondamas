import { isCuitLimited, type CuitFields } from '../arca/cuit-deadline';
import { STORE_PAUSED, STORE_SUSPENDED } from '../moderation/suspension';

/** The store has no way to be paid online: its customers arrange the order in the chat. */
export const NO_ONLINE_PAYMENTS =
  'Este negocio todavía no cobra online. Escribile por el chat para coordinar tu pedido.';

/** What says whether a business takes online orders at this moment. */
export const ORDERS_OPEN_SELECT = {
  pedidosPausadosHasta: true,
  createdAt: true,
  cuitEstado: true,
  cuitExento: true,
  suspendidaAt: true,
  pausadaPorPagoAt: true,
} as const;

/**
 * Why a store takes no online orders right now, in the customer's words; null when it does. The
 * cart says it before paying and the checkout refuses with the same words.
 */
export function ordersClosedReason(
  business: CuitFields & {
    pedidosPausadosHasta: Date | null;
    suspendidaAt: Date | null;
    pausadaPorPagoAt?: Date | null;
  },
  now = new Date(),
): string | null {
  // OR-B4-065: Wapsell suspended the store.
  if (business.suspendidaAt) return STORE_SUSPENDED;
  // OR-B4-071: the plan went 7 days unpaid.
  if (business.pausadaPorPagoAt) return STORE_PAUSED;
  // OR-B4-058 rule 1: 90 days without a validated CUIT, no online orders (the panel works).
  if (isCuitLimited(business, now)) {
    return 'Este negocio no está tomando pedidos online por ahora. Podés escribirle por el chat.';
  }
  // Fase 3: a store that paused its orders takes none until then.
  const until = business.pedidosPausadosHasta;
  if (!until || until.getTime() <= now.getTime()) return null;
  const time = until.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
  return `El negocio no está tomando pedidos ahora. Probá de nuevo después de las ${time}.`;
}
