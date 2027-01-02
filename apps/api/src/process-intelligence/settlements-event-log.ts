import { median, share } from './collaborations-event-log';

/**
 * SSD-STL-001 §28: the event log of the accounts with creators, rebuilt read-only from the accounts
 * and the audit trail every change already writes. One case per account: a creator and a month.
 *
 * No amounts, no names and no free text. It never grades who pays well (§28.D).
 */
export const SETTLEMENT_ACTIVITIES = {
  OPENED: 'SettlementOpened',
  ADJUSTED: 'SettlementAdjusted',
  PRICED: 'SettlementFeePriced',
  DUE: 'SettlementDue',
  NOTHING_DUE: 'SettlementNothingDue',
  REPORTED: 'PaymentReported',
  DISPUTED: 'PaymentDisputed',
  CONFIRMED: 'PaymentConfirmed',
} as const;
const A = SETTLEMENT_ACTIVITIES;
/** What one transaction wrote at the same instant is told in this order. */
const ORDER: string[] = Object.values(A);

type Actor = 'COMERCIO' | 'CREADOR' | 'SISTEMA';
const BY_ACTION: Record<string, [string, Actor]> = {
  LIQUIDACION_AJUSTE: [A.ADJUSTED, 'COMERCIO'],
  LIQUIDACION_AJUSTE_ANULADO: [A.ADJUSTED, 'COMERCIO'],
  LIQUIDACION_MONTO_CARGADO: [A.PRICED, 'COMERCIO'],
  LIQUIDACION_CERRADA: [A.DUE, 'SISTEMA'],
  LIQUIDACION_PAGO_INFORMADO: [A.REPORTED, 'COMERCIO'],
  LIQUIDACION_NO_RECIBIDA: [A.DISPUTED, 'CREADOR'],
  LIQUIDACION_CONFIRMADA: [A.CONFIRMED, 'CREADOR'],
};

export interface SettlementEvent {
  /** The account. */
  caseId: string;
  activity: string;
  at: Date;
  actor: Actor;
  source: string;
}
export interface SettlementTrailRow {
  id: string;
  entidadId: string | null;
  accion: string;
  fechaHora: Date;
  valoresPosteriores: unknown;
}

export function buildSettlementsEventLog(
  trail: SettlementTrailRow[],
  accounts: { id: string; createdAt: Date }[],
): SettlementEvent[] {
  const known = new Set(accounts.map((a) => a.id));
  const opened = accounts.map((a): SettlementEvent => ({
    caseId: a.id,
    activity: A.OPENED,
    at: a.createdAt,
    actor: 'SISTEMA',
    source: `Settlement:${a.id}`,
  }));
  const changes = trail.flatMap((row): SettlementEvent[] => {
    const entry = BY_ACTION[row.accion];
    if (!entry || !row.entidadId || !known.has(row.entidadId)) return [];
    const [activity, actor] = entry;
    const after = (row.valoresPosteriores ?? {}) as { estado?: string };
    const nothing = activity === A.DUE && after.estado === 'SIN_PAGO';
    return [
      {
        caseId: row.entidadId,
        activity: nothing ? A.NOTHING_DUE : activity,
        at: row.fechaHora,
        actor,
        source: `AuditLog:${row.id}`,
      },
    ];
  });
  return [...opened, ...changes].sort(
    (a, b) =>
      a.caseId.localeCompare(b.caseId) ||
      a.at.getTime() - b.at.getTime() ||
      ORDER.indexOf(a.activity) - ORDER.indexOf(b.activity),
  );
}

const DAY_MS = 24 * 60 * 60_000;
/** §32: an account waiting longer than this is late. */
export const LATE_DAYS = 30;
/** What is said of the path: adjusting or pricing would make every case different. */
const PATH = new Set<string>([A.DUE, A.NOTHING_DUE, A.REPORTED, A.DISPUTED, A.CONFIRMED]);

/** What one account says: how long it took, and what should never happen. */
function follow(events: SettlementEvent[], now: Date) {
  const first = (activity: string) => events.findIndex((e) => e.activity === activity);
  const [due, reported, disputed, confirmed] = [A.DUE, A.REPORTED, A.DISPUTED, A.CONFIRMED].map(
    first,
  );
  const days = (from: number, to?: number) =>
    ((to === undefined ? now : events[to].at).getTime() - events[from].at.getTime()) / DAY_MS;
  return {
    pagada: reported >= 0,
    disputada: disputed >= 0,
    diasHastaInformar: due >= 0 && reported >= 0 ? days(due, reported) : undefined,
    diasHastaConfirmar: due >= 0 && confirmed >= 0 ? days(due, confirmed) : undefined,
    atrasada: due >= 0 && reported < 0 && days(due) > LATE_DAYS,
    pagoSinCierre: reported >= 0 && (due < 0 || due > reported),
    confirmadaSinPago: confirmed >= 0 && (reported < 0 || reported > confirmed),
    camino: events
      .filter((e) => PATH.has(e.activity))
      .map((e) => e.activity)
      .join(' > '),
  };
}

/** §28.C and E: how long until it is settled, how often it did not arrive, and by which paths. */
export function settlementsAnalysis(log: SettlementEvent[], now: Date) {
  const cases = new Map<string, SettlementEvent[]>();
  for (const e of log) cases.set(e.caseId, [...(cases.get(e.caseId) ?? []), e]);
  const followed = [...cases.values()].map((events) => follow(events, now));
  const count = (is: (c: (typeof followed)[number]) => boolean) => followed.filter(is).length;
  const variants = new Map<string, number>();
  for (const { camino } of followed) {
    if (camino) variants.set(camino, (variants.get(camino) ?? 0) + 1);
  }
  return {
    diasHastaInformar: median(followed.flatMap((c) => c.diasHastaInformar ?? [])),
    diasHastaConfirmar: median(followed.flatMap((c) => c.diasHastaConfirmar ?? [])),
    porcentajeEnDisputa: share(
      count((c) => c.disputada),
      count((c) => c.pagada),
    ),
    atrasadas: count((c) => c.atrasada),
    conformidad: {
      pagosSinCierre: count((c) => c.pagoSinCierre),
      confirmadasSinPago: count((c) => c.confirmadaSinPago),
    },
    variantes: [...variants]
      .map(([secuencia, cuentas]) => ({ secuencia, cuentas }))
      .sort((a, b) => b.cuentas - a.cuentas || a.secuencia.localeCompare(b.secuencia)),
  };
}
