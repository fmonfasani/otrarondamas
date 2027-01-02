import type { PlanWapsell } from '@prisma/client';
import { planInfo } from '../negocio/planes';
import { addMonths, GRACE_DAYS } from '../suscripcion/suscripcion-rules';

/**
 * SSD-RNT-001 — Wapsell's own recurring revenue, from the plan charges Mercado Pago approved
 * (OR-B4-074). Pure. Only money really charged counts: free days, gratificaciones and pending
 * cards never add to the MRR. Amounts are pesos as charged, IVA included.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const AR_OFFSET_MS = 3 * 60 * 60 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

export interface ApprovedCharge {
  businessId: string;
  monto: number;
  meses: number;
  createdAt: Date;
  /** When its subscription was cancelled, if it was. */
  canceladaAt: Date | null;
}

/** First instant of a month (YYYY-MM) in Argentina (UTC-3, no daylight saving). */
const startOf = (month: string) => new Date(Date.parse(`${month}-01T00:00:00Z`) + AR_OFFSET_MS);

/** The last `count` months in Argentina, the current one included, oldest first. */
export function lastMonths(count: number, now: Date): string[] {
  const local = new Date(now.getTime() - AR_OFFSET_MS);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - (count - 1 - i), 1))
      .toISOString()
      .slice(0, 7),
  );
}

/**
 * What each Business pays a month at an instant: its last approved charge, while what it paid (and
 * the days of grace before the store pauses) lasts and its subscription is not cancelled.
 */
export function payingAt(charges: ApprovedCharge[], at: Date): Map<string, number> {
  const last = new Map<string, ApprovedCharge>();
  for (const charge of charges) {
    if (charge.createdAt.getTime() > at.getTime()) continue;
    const known = last.get(charge.businessId);
    if (!known || known.createdAt.getTime() < charge.createdAt.getTime()) {
      last.set(charge.businessId, charge);
    }
  }
  const paying = new Map<string, number>();
  for (const [businessId, charge] of last) {
    const until = addMonths(charge.createdAt, charge.meses).getTime() + GRACE_DAYS * DAY_MS;
    const cancelled = charge.canceladaAt !== null && charge.canceladaAt.getTime() <= at.getTime();
    if (!cancelled && until > at.getTime()) paying.set(businessId, charge.monto / charge.meses);
  }
  return paying;
}

const sum = (values: Iterable<number>) => [...values].reduce((total, v) => total + v, 0);

/** How the MRR went from one instant to another: new, more, less and lost. */
export function movement(before: Map<string, number>, after: Map<string, number>) {
  let nuevo = 0;
  let expansion = 0;
  let contraccion = 0;
  let perdido = 0;
  let bajas = 0;
  for (const [id, amount] of after) {
    const previous = before.get(id);
    if (previous === undefined) nuevo += amount;
    else if (amount > previous) expansion += amount - previous;
    else contraccion += previous - amount;
  }
  for (const [id, amount] of before) {
    if (after.has(id)) continue;
    perdido += amount;
    bajas += 1;
  }
  const inicial = sum(before.values());
  return {
    nuevo: round2(nuevo),
    expansion: round2(expansion),
    contraccion: round2(contraccion),
    perdido: round2(perdido),
    bajas,
    /** Share of the paying Businesses that left. */
    churn: percent(bajas, before.size),
    /** Net revenue retention: what the ones already paying pay now, over what they paid. */
    nrr: percent(inicial + expansion - contraccion - perdido, inicial),
  };
}

export interface RevenueInput {
  cobros: ApprovedCharge[];
  /** Live subscriptions: with the card in and no charge yet, they are in their free days. */
  suscripciones: Array<{ businessId: string; estado: string; montoMensual: number }>;
  gratificaciones: Array<{ plan: PlanWapsell; porcentaje: number }>;
  negocios: number;
}

export function saasRevenue(input: RevenueInput, months: string[], now: Date) {
  const current = payingAt(input.cobros, now);
  const charged = new Set(input.cobros.map((c) => c.businessId));
  const mrr = sum(current.values());
  const trial = input.suscripciones.filter(
    (s) => s.estado === 'ACTIVA' && !charged.has(s.businessId),
  );
  const atRisk = new Set(
    input.suscripciones.filter((s) => s.estado === 'EN_MORA').map((s) => s.businessId),
  );
  return {
    mrr: round2(mrr),
    arr: round2(mrr * 12),
    negocios: input.negocios,
    pagan: current.size,
    /** MRR by paying Business; null while nobody pays. */
    arpa: current.size ? round2(mrr / current.size) : null,
    enPrueba: { negocios: trial.length, mrr: round2(sum(trial.map((s) => s.montoMensual))) },
    enRiesgo: {
      negocios: [...current.keys()].filter((id) => atRisk.has(id)).length,
      mrr: round2(sum([...current].filter(([id]) => atRisk.has(id)).map(([, amount]) => amount))),
    },
    /** What Wapsell gives away a month, at list price (Holding has none). */
    bonificado: {
      negocios: input.gratificaciones.length,
      monto: round2(
        sum(
          input.gratificaciones.map(
            (g) => ((planInfo(g.plan).precioMensual ?? 0) * g.porcentaje) / 100,
          ),
        ),
      ),
    },
    meses: months.map((mes, i) => {
      const from = startOf(mes);
      const next = months[i + 1];
      // The instant before the next month starts; the current month, up to now.
      const end = next ? new Date(startOf(next).getTime() - 1) : now;
      const before = payingAt(input.cobros, new Date(from.getTime() - 1));
      const after = payingAt(input.cobros, end);
      const cobrado = input.cobros
        .filter((c) => c.createdAt >= from && c.createdAt <= end)
        .map((c) => c.monto);
      return {
        mes,
        mrr: round2(sum(after.values())),
        pagan: after.size,
        cobrado: round2(sum(cobrado)),
        ...movement(before, after),
      };
    }),
  };
}

export type SaasRevenue = ReturnType<typeof saasRevenue>;
