/**
 * SSD-ATR-001 §28: the two event logs of Attribution, rebuilt read-only from what it already
 * writes. No new tables, nobody's name: the creator is never a column and neither is the buyer.
 *
 * - Code: one case per AttributionCode, from its audit trail.
 * - Attributed sale: one case per sale; a capture whose order or checkout never became a sale keeps
 *   its own id as the case, so the captures that are lost can be counted (§28.E).
 *
 * Limits: a sale with a capture and no record is «rejected» once the recorder had time to see it;
 * the reason (own purchase, or a creator whose account is gone) is not stored anywhere.
 */
export const CODE_ACTIVITIES = {
  PROPOSED: 'CodeProposed',
  ACCEPTED: 'CodeAccepted',
  REJECTED: 'CodeRejected',
  PAUSED: 'CodePaused',
  RESUMED: 'CodeResumed',
  RETIRED: 'CodeRetired',
} as const;

export const ATTRIBUTION_ACTIVITIES = {
  CAPTURED: 'CaptureRecorded',
  RECORDED: 'AttributionRecorded',
  REJECTED: 'AttributionRejected',
  ADJUSTED: 'AttributionAdjusted',
  REVERSED: 'AttributionReversed',
} as const;

const BY_ACTION: Record<string, string> = {
  ATRIBUCION_CODIGO_PROPUESTO: CODE_ACTIVITIES.PROPOSED,
  ATRIBUCION_CODIGO_ACEPTADO: CODE_ACTIVITIES.ACCEPTED,
  ATRIBUCION_CODIGO_RECHAZADO: CODE_ACTIVITIES.REJECTED,
  ATRIBUCION_CODIGO_PAUSADO: CODE_ACTIVITIES.PAUSED,
  ATRIBUCION_CODIGO_ACTIVADO: CODE_ACTIVITIES.RESUMED,
  ATRIBUCION_CODIGO_BAJA: CODE_ACTIVITIES.RETIRED,
};

/** The recorder runs every 30 seconds; before this a sale is pending, not rejected. */
export const RECORDER_GRACE_MS = 10 * 60_000;

export interface AttributionEvent {
  caseId: string;
  activity: string;
  at: Date;
  codeId: string;
  /** LINK | CODIGO_MOSTRADOR | CODIGO_CHECKOUT, on the capture. */
  via: string | null;
  /** What was attributed, or taken off (negative). */
  monto: number | null;
  source: string;
}

export interface CodeTrailRow {
  id: string;
  entidadId: string | null;
  accion: string;
  fechaHora: Date;
}
export interface CaptureRow {
  id: string;
  origenTipo: string;
  origenId: string;
  codeId: string;
  via: string;
  capturadoAt: Date;
}
export interface AttributedSaleRow {
  id: string;
  pedidoId: string | null;
  createdAt: Date;
}
export interface RecordRow {
  id: string;
  ventaId: string;
  codeId: string;
  montoAtribuido: unknown;
  estado: string;
  createdAt: Date;
  AttributionAdjustment: { id: string; monto: unknown; createdAt: Date }[];
}

export function buildCodeEventLog(trail: CodeTrailRow[]): AttributionEvent[] {
  const order = Object.values(CODE_ACTIVITIES) as string[];
  return trail
    .flatMap((row) =>
      row.entidadId && BY_ACTION[row.accion]
        ? [
            {
              caseId: row.entidadId,
              activity: BY_ACTION[row.accion],
              at: row.fechaHora,
              codeId: row.entidadId,
              via: null,
              monto: null,
              source: `AuditLog:${row.id}`,
            },
          ]
        : [],
    )
    .sort(
      (a, b) =>
        a.caseId.localeCompare(b.caseId) ||
        a.at.getTime() - b.at.getTime() ||
        order.indexOf(a.activity) - order.indexOf(b.activity),
    );
}

/**
 * `orders` maps a paid checkout to its order: both have a capture, and it is the same one
 * (D-ATR-08 A), so the checkout's is left out.
 */
export function buildAttributionEventLog(
  captures: CaptureRow[],
  sales: AttributedSaleRow[],
  records: RecordRow[],
  orders: ReadonlyMap<string, string>,
  now: Date,
): AttributionEvent[] {
  const A = ATTRIBUTION_ACTIVITIES;
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const saleByOrder = new Map(sales.flatMap((s) => (s.pedidoId ? [[s.pedidoId, s] as const] : [])));
  const recordBySale = new Map(records.map((r) => [r.ventaId, r]));
  const captured = new Set(captures.map((c) => `${c.origenTipo}:${c.origenId}`));
  const log: AttributionEvent[] = [];
  for (const c of captures) {
    if (c.origenTipo === 'CHECKOUT' && captured.has(`PEDIDO:${orders.get(c.origenId)}`)) continue;
    const sale = c.origenTipo === 'VENTA' ? saleById.get(c.origenId) : saleByOrder.get(c.origenId);
    const caseId = sale?.id ?? c.origenId;
    const base = { caseId, codeId: c.codeId, via: null, monto: null };
    log.push({
      ...base,
      activity: A.CAPTURED,
      at: c.capturadoAt,
      via: c.via,
      source: `AttributionCapture:${c.id}`,
    });
    if (!sale) continue;
    const record = recordBySale.get(sale.id);
    if (!record) {
      if (now.getTime() - sale.createdAt.getTime() > RECORDER_GRACE_MS) {
        log.push({ ...base, activity: A.REJECTED, at: sale.createdAt, source: `Venta:${sale.id}` });
      }
      continue;
    }
    log.push(...recordEvents(record, base));
  }
  return log;
}

function recordEvents(
  record: RecordRow,
  base: Pick<AttributionEvent, 'caseId' | 'codeId' | 'via' | 'monto'>,
): AttributionEvent[] {
  const A = ATTRIBUTION_ACTIVITIES;
  const source = `AttributionRecord:${record.id}`;
  const taken = [...record.AttributionAdjustment].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const events: AttributionEvent[] = [
    {
      ...base,
      activity: A.RECORDED,
      at: record.createdAt,
      monto: Number(record.montoAtribuido),
      source,
    },
    ...taken.map((a) => ({
      ...base,
      activity: A.ADJUSTED,
      at: a.createdAt,
      monto: Number(a.monto),
      source: `AttributionAdjustment:${a.id}`,
    })),
  ];
  if (record.estado === 'REVERTIDA') {
    events.push({
      ...base,
      activity: A.REVERSED,
      at: taken.at(-1)?.createdAt ?? record.createdAt,
      source,
    });
  }
  return events;
}

const HOUR_MS = 60 * 60_000;
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** §28.C: how long creators take to accept, link or code, what captures become, and reversals. */
export function attributionAnalysis(codes: AttributionEvent[], sales: AttributionEvent[]) {
  const proposed = new Map(
    codes.filter((e) => e.activity === CODE_ACTIVITIES.PROPOSED).map((e) => [e.caseId, e.at]),
  );
  const waits = codes
    .filter((e) => e.activity === CODE_ACTIVITIES.ACCEPTED && proposed.has(e.caseId))
    .map((e) => (e.at.getTime() - (proposed.get(e.caseId) as Date).getTime()) / HOUR_MS)
    .sort((a, b) => a - b);
  const middle = Math.floor(waits.length / 2);
  const median = waits.length % 2 ? waits[middle] : (waits[middle - 1] + waits[middle]) / 2;

  const count = (activity: string) => sales.filter((e) => e.activity === activity).length;
  const captures = sales.filter((e) => e.activity === ATTRIBUTION_ACTIVITIES.CAPTURED);
  const attributed = count(ATTRIBUTION_ACTIVITIES.RECORDED);
  const byCode = new Map<string, { atribuidas: number; revertidas: number }>();
  for (const e of sales) {
    const row = byCode.get(e.codeId) ?? { atribuidas: 0, revertidas: 0 };
    if (e.activity === ATTRIBUTION_ACTIVITIES.RECORDED) row.atribuidas += 1;
    if (e.activity === ATTRIBUTION_ACTIVITIES.REVERSED) row.revertidas += 1;
    byCode.set(e.codeId, row);
  }
  return {
    horasHastaAceptar: waits.length ? Math.round(median * 10) / 10 : null,
    capturas: captures.length,
    porcentajeLink: share(captures.filter((e) => e.via === 'LINK').length, captures.length),
    atribuidas: attributed,
    porcentajeAtribuidas: share(attributed, captures.length),
    reversionPorCodigo: [...byCode]
      .filter(([, r]) => r.atribuidas > 0)
      .map(([codeId, r]) => ({ codeId, ...r, porcentaje: share(r.revertidas, r.atribuidas) }))
      .sort((a, b) => b.porcentaje - a.porcentaje || a.codeId.localeCompare(b.codeId)),
  };
}
