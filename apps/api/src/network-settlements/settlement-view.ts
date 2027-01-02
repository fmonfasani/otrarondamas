import { Prisma } from '@prisma/client';
import type { CampaignNames } from '../collaborations/collaboration.reader';
import { toDay } from '../collaborations/collaboration-rules';

export const ACCOUNT = {
  id: true,
  businessId: true,
  creadorUserId: true,
  anio: true,
  mes: true,
  estado: true,
  total: true,
  pagadoMonto: true,
  /** Fees «a convenir» the business still has to fill in. */
  _count: { select: { SettlementLine: { where: { monto: null } } } },
} satisfies Prisma.SettlementSelect;
type AccountRow = Prisma.SettlementGetPayload<{ select: typeof ACCOUNT }>;

export const DETAIL = {
  ...ACCOUNT,
  SettlementLine: {
    select: {
      id: true,
      tipo: true,
      agreementId: true,
      fecha: true,
      monto: true,
      motivo: true,
      estado: true,
    },
    orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
  SettlementPayment: {
    select: {
      id: true,
      fecha: true,
      monto: true,
      referencia: true,
      comprobanteCreador: true,
      confirmadoAt: true,
      noRecibidoAt: true,
      noRecibidoMotivo: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.SettlementSelect;
export type DetailRow = Prisma.SettlementGetPayload<{ select: typeof DETAIL }>;

/** The ids of the person and the business stay here. */
export const accountView = (s: AccountRow) => ({
  id: s.id,
  anio: s.anio,
  mes: s.mes,
  estado: s.estado,
  total: s.total.toFixed(2),
  pagado: s.pagadoMonto.toFixed(2),
  faltaMonto: s._count.SettlementLine > 0,
});

/**
 * D-STL-07 A: what comes from sales goes by day, never sale by sale. Both parties read this same list
 * (HU-STL-02); only what is not a sale has an id, since nothing can be done on the others.
 */
export function linesView(rows: DetailRow['SettlementLine'], names: Map<string, CampaignNames>) {
  const days = new Map<string, { ventas: number; monto: Prisma.Decimal }>();
  const keyOf = (l: (typeof rows)[number]) =>
    l.tipo === 'PORCENTAJE' || l.tipo === 'REVERSION'
      ? `${l.tipo} ${l.agreementId} ${toDay(l.fecha)}`
      : null;
  return rows
    .filter((l) => {
      const key = keyOf(l);
      if (!key) return true;
      const day = days.get(key);
      if (!day) {
        days.set(key, { ventas: 1, monto: l.monto ?? new Prisma.Decimal(0) });
        return true;
      }
      day.ventas += 1;
      day.monto = day.monto.plus(l.monto ?? 0);
      return false;
    })
    .map((l) => {
      const day = days.get(keyOf(l) ?? '');
      return {
        id: day ? null : l.id,
        tipo: l.tipo,
        fecha: toDay(l.fecha),
        acuerdoId: l.agreementId,
        campana: (l.agreementId && names.get(l.agreementId)?.campana.nombre) || null,
        /** Null only in a fee «a convenir» that the business has to fill in. */
        monto: (day?.monto ?? l.monto)?.toFixed(2) ?? null,
        /** How many sales, or returns, of that day. */
        cantidad: day?.ventas ?? null,
        motivo: l.motivo,
        anulada: l.estado === 'ANULADA',
      };
    });
}

export const paymentsView = (rows: DetailRow['SettlementPayment']) =>
  rows.map((p) => ({ ...p, fecha: toDay(p.fecha), monto: p.monto.toFixed(2) }));
