import { Prisma } from '@prisma/client';

export type SupplierDocumentKind = 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO';

/** An invoice or delivery note already applied to the order and not replaced. */
export interface ChargeApplication {
  id: string;
  tipo: SupplierDocumentKind;
  importeAplicado: Prisma.Decimal.Value;
  cubre: Prisma.Decimal.Value;
}

/** What the order has before the document is applied. */
export interface OrderDocumentState {
  /** What was received, at the line's cost (D-PROC-04). */
  recibido: Prisma.Decimal.Value;
  saldo: Prisma.Decimal.Value;
  cargos: ChargeApplication[];
  /** What returns already took off the order (D-PROC-08). */
  devuelto: Prisma.Decimal.Value;
  /** What earlier credit notes already stood for of those returns. */
  devueltoCubierto: Prisma.Decimal.Value;
}

export interface DocumentApplication {
  /** The received (or returned) value this application stands for. */
  cubre: Prisma.Decimal;
  /** What it adds to the order's saldo (negative takes off). */
  ajuste: Prisma.Decimal;
  /** Delivery-note applications this invoice replaces. */
  reemplaza: string[];
}

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const money = (value: Prisma.Decimal) => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/**
 * D-PROC-05 / D-PROC-04 / D-PROC-08, with the rules the Owner picked on 2026-12-28 for an order that
 * gets more than one document ("La factura fija la deuda"):
 *
 * - An invoice or a delivery note stands for what was received and no document covers yet; the
 *   difference with its amount is an adjustment of the saldo. An invoice also replaces the order's
 *   delivery notes: their amount stops counting and the invoice's counts instead.
 * - A debit note adds its whole amount.
 * - A credit note takes its amount off, except the part that a return already took off.
 *
 * Pure: the caller reads the order under a lock and writes the result.
 */
export function applySupplierDocument(
  tipo: SupplierDocumentKind,
  importeAplicado: Prisma.Decimal.Value,
  order: OrderDocumentState,
): DocumentApplication {
  const amount = money(D(importeAplicado));
  if (tipo === 'NOTA_DEBITO') {
    return { cubre: D(0), ajuste: amount, reemplaza: [] };
  }
  if (tipo === 'NOTA_CREDITO') {
    const pendingReturns = Prisma.Decimal.max(0, D(order.devuelto).minus(order.devueltoCubierto));
    const cubre = Prisma.Decimal.min(amount, pendingReturns);
    return { cubre, ajuste: money(cubre.minus(amount)), reemplaza: [] };
  }
  const covered = order.cargos.reduce((sum, c) => sum.plus(c.cubre), D(0));
  const uncovered = Prisma.Decimal.max(0, money(D(order.recibido)).minus(covered));
  if (tipo === 'REMITO') {
    return { cubre: uncovered, ajuste: money(amount.minus(uncovered)), reemplaza: [] };
  }
  const notes = order.cargos.filter((c) => c.tipo === 'REMITO');
  const notesCover = notes.reduce((sum, c) => sum.plus(c.cubre), D(0));
  const notesAmount = notes.reduce((sum, c) => sum.plus(c.importeAplicado), D(0));
  return {
    cubre: uncovered.plus(notesCover),
    ajuste: money(amount.minus(uncovered).minus(notesAmount)),
    reemplaza: notes.map((c) => c.id),
  };
}

/** BR-PROC-029: the document's date plus the supplier's days to pay (none means cash). */
export function documentDueDate(fecha: Date, plazoPagoDias: number | null | undefined): Date {
  const due = new Date(fecha);
  due.setUTCDate(due.getUTCDate() + Math.max(0, plazoPagoDias ?? 0));
  return due;
}

/**
 * A calendar day typed in the panel (YYYY-MM-DD) as an instant that is the same day in Argentina
 * and in UTC (noon UTC is 9 AM in Argentina).
 */
export function calendarDay(day: string): Date {
  return new Date(`${day}T12:00:00.000Z`);
}

export type DueGroup = 'VENCIDO' | 'ESTA_SEMANA' | 'MAS_ADELANTE';

/** D-PROC-20 / PROC-V14: overdue, due within 7 days, or later; days compared as YYYY-MM-DD. */
export function dueGroup(dueDay: string, today: string): DueGroup {
  if (dueDay < today) return 'VENCIDO';
  const week = calendarDay(today);
  week.setUTCDate(week.getUTCDate() + 7);
  return dueDay <= week.toISOString().slice(0, 10) ? 'ESTA_SEMANA' : 'MAS_ADELANTE';
}

/** Whole days from one YYYY-MM-DD to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((calendarDay(to).getTime() - calendarDay(from).getTime()) / 86_400_000);
}

const KIND_LABEL: Record<SupplierDocumentKind, string> = {
  FACTURA: 'Factura',
  REMITO: 'Remito',
  NOTA_CREDITO: 'Nota de crédito',
  NOTA_DEBITO: 'Nota de débito',
};

/** «Factura A 0008-00010294», as it is printed. */
export function documentLabel(doc: {
  tipo: SupplierDocumentKind;
  letra: string;
  puntoVenta: number;
  numero: number;
}): string {
  const pv = String(doc.puntoVenta).padStart(4, '0');
  const n = String(doc.numero).padStart(8, '0');
  return `${KIND_LABEL[doc.tipo]} ${doc.letra} ${pv}-${n}`;
}
