import { argentinaDay } from '../sales/sale-daily-counters';

/**
 * Plan v2 stage H «Conteo diario sugerido»: each day a few products to count, so a seller working
 * alone keeps the stock right without stopping the store. Pure, so the order is easy to test.
 */
export const DAILY_COUNT = 5;
/** A count difference this recent asks to count the product again… */
export const DIFFERENCE_DAYS = 60;
/** …once this many days have passed since that count. */
export const RECOUNT_AFTER_DAYS = 7;
/** Purchases looked at: entries older than this are not «new» anymore. */
export const PURCHASE_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export type CountReason = 'COMPRA' | 'DIFERENCIA' | 'ANTIGUO';

export interface CountCandidate {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  contadoEn: Date | null;
  stock: number;
}

export interface CountSuggestion extends CountCandidate {
  razon: CountReason;
  /** Why, in a few words, to show beside it. */
  motivo: string;
}

/** A product and when something happened to it (a purchase entry, a count difference). */
export interface Happened {
  productoId: string;
  at: Date;
}

const shortDay = (at: Date) => {
  const [, month, day] = argentinaDay(at).split('-');
  return `${day}/${month}`;
};

/** The latest time each product shows up in `events`. */
function latest(events: Happened[]): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const e of events) {
    const seen = out.get(e.productoId);
    if (!seen || e.at > seen) out.set(e.productoId, e.at);
  }
  return out;
}

function sinceCount(contadoEn: Date | null, now: Date): string {
  if (!contadoEn) return 'Nunca se contó';
  const days = Math.floor((now.getTime() - contadoEn.getTime()) / DAY_MS);
  return days <= 1 ? 'Se contó ayer' : `Se contó hace ${days} días`;
}

/**
 * Up to `limit` products, in this order: what came in through a purchase after its last count
 * (newest first); what had a count difference lately and was counted more than a week ago; then
 * what was never counted or counted longest ago, with stock. Nothing counted today comes back.
 */
export function pickDailyCount(
  products: Map<string, CountCandidate>,
  purchases: Happened[],
  differences: Happened[],
  oldest: CountCandidate[],
  now: Date,
  limit = DAILY_COUNT,
): CountSuggestion[] {
  const today = argentinaDay(now);
  const picked: CountSuggestion[] = [];
  const taken = new Set<string>();
  const take = (p: CountCandidate | undefined, razon: CountReason, motivo: string) => {
    if (!p || taken.has(p.productoId) || picked.length >= limit) return;
    if (p.contadoEn && argentinaDay(p.contadoEn) === today) return;
    taken.add(p.productoId);
    picked.push({ ...p, razon, motivo });
  };

  const bought = [...latest(purchases)].sort((a, b) => b[1].getTime() - a[1].getTime());
  for (const [id, at] of bought) {
    const p = products.get(id);
    if (p && (!p.contadoEn || p.contadoEn < at))
      take(p, 'COMPRA', `Entró por compra el ${shortDay(at)}`);
  }
  const recount = new Date(now.getTime() - RECOUNT_AFTER_DAYS * DAY_MS);
  const differed = [...latest(differences)].sort((a, b) => b[1].getTime() - a[1].getTime());
  for (const [id, at] of differed) {
    const p = products.get(id);
    if (p && (!p.contadoEn || p.contadoEn <= recount)) {
      take(p, 'DIFERENCIA', `Tuvo diferencia en el conteo del ${shortDay(at)}`);
    }
  }
  for (const p of oldest) {
    if (p.stock > 0) take(p, 'ANTIGUO', sinceCount(p.contadoEn, now));
  }
  return picked;
}
