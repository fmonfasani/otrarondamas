import { parseArsNumber } from './format';
import { paymentFrom, type PaymentInput } from './sales';

/** OR-B4-081: the customers' current account, as GET /cuenta-corriente and GET /clientes/:id/deuda answer it. */
export interface Debtor {
  id: string;
  nombre: string;
  telefono: string | null;
  deuda: string;
  /** The oldest debt's day, YYYY-MM-DD. */
  desde: string;
  cantidad: number;
}
export interface Debtors {
  total: string;
  clientes: Debtor[];
}
export interface SaleDebt {
  id: string;
  numero: number | null;
  fecha: string;
  total?: string;
  saldo: string;
}
export interface PriorDebt {
  id: string;
  /** YYYY-MM-DD. */
  fecha: string;
  nota?: string | null;
  monto?: string;
  saldo: string;
}
export interface Account {
  deuda: string;
  ventas: SaleDebt[];
  anteriores: PriorDebt[];
}

/** Mirrors the matrix: who sees the accounts collects; only Owner and Admin write a prior debt. */
export const canWritePriorDebts = (role: string) => ['OWNER', 'ADMIN'].includes(role);

/** Today in Argentina, YYYY-MM-DD. */
export const todayBA = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** "2026-12-30" as "30/12/2026", without passing through a time zone. */
export const formatDay = (day: string) => day.split('-').reverse().join('/');

/** How long ago, as people say it: hoy, ayer, hace 5 días. */
export function sinceText(day: string, today = todayBA()): string {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return 'hoy';
  return days === 1 ? 'ayer' : `hace ${days} días`;
}

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The debtors whose name or phone has the text (accents do not matter). */
export function searchDebtors(debtors: Debtor[], query: string): Debtor[] {
  const text = plain(query.trim());
  if (!text) return debtors;
  return debtors.filter((d) => plain(d.nombre).includes(text) || (d.telefono ?? '').includes(text));
}

/** A typed amount in pesos, positive and with cents at most; null when it is not one. */
export function amountFrom(raw: FormDataEntryValue | null): number | null {
  const n = parseArsNumber(raw);
  if (n === null || Number.isNaN(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/** What the customer pays now: all or part of `owed`, by one method. */
export function collectionFrom(form: FormData, owed: number): PaymentInput {
  const amount = amountFrom(form.get('monto'));
  if (amount === null) return { ok: false, message: 'Escribí cuánto paga, en números.' };
  if (amount > owed + 0.001) return { ok: false, message: 'Paga más de lo que debe. Si te da de más en efectivo, ponelo en «Paga con» y te decimos el vuelto.' };
  return paymentFrom(form, amount);
}

export type PriorDebtInput =
  | { ok: true; clienteId: string | null; cliente: { nombre: string; telefono?: string } | null; body: { monto: number; fecha?: string; nota?: string } }
  | { ok: false; message: string };

/** «Anotar lo que ya debía»: an existing customer, or a new one with name and phone. */
export function priorDebtFrom(form: FormData): PriorDebtInput {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const clienteId = text('clienteId') || null;
  const nombre = text('nombre');
  if (!clienteId && !nombre) return { ok: false, message: 'Elegí el cliente o escribí el nombre.' };
  const monto = amountFrom(form.get('monto'));
  if (monto === null) return { ok: false, message: 'Escribí cuánto debe, en números.' };
  const fecha = text('fecha');
  if (fecha && fecha > todayBA()) return { ok: false, message: 'La fecha no puede ser futura.' };
  const telefono = text('telefono');
  const nota = text('nota').slice(0, 200);
  return {
    ok: true,
    clienteId,
    cliente: clienteId ? null : { nombre, ...(telefono ? { telefono } : {}) },
    body: { monto, ...(fecha ? { fecha } : {}), ...(nota ? { nota } : {}) },
  };
}

const CODES: Record<string, string> = {
  PAGO_EXCEDE_SALDO: 'Paga más de lo que debe. Recargá la página: puede que alguien ya le haya cobrado.',
  MEDIO_PAGO_DEL_DESCUENTO: 'Una de sus ventas tiene el descuento de un medio de pago: cobrala con ese medio.',
  FECHA_FUTURA: 'La fecha no puede ser futura.',
  FECHA_INVALIDA: 'La fecha no es válida.',
  DEUDA_CON_COBROS: 'Ya se cobró una parte de esta deuda: no se puede anular.',
  DEUDA_ANULADA: 'Esa deuda ya estaba anulada.',
  DEUDA_NO_ENCONTRADA: 'Esa deuda ya no existe.',
  MOTIVO_REQUERIDO: 'Contá por qué la anulás (al menos 3 letras).',
};

/** The API's code in words, or null when this screen has none for it. */
export const accountErrorMessage = (code: string): string | null => CODES[code] ?? null;
