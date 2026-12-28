import { parseArsNumber } from './format';
import type { Purchase } from './inventory';

/** D-PROC-07 / BR-PROC-033: how a supplier is paid, as the API's MedioPagoProveedor. */
export const PAYMENT_METHODS = [
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'TRANSFERENCIA', label: 'Transferencia' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'OTRO', label: 'Otro' },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];

export const paymentMethodLabel = (value: string | null | undefined, fallback = '') =>
  PAYMENT_METHODS.find((m) => m.value === value)?.label ?? fallback;

/** A payment to the supplier, as GET /compras/:id/pagos lists it. */
export interface SupplierPayment {
  id: string;
  monto: string;
  medio: PaymentMethod | null;
  medioPago: string;
  referencia: string | null;
  notas: string | null;
  fecha: string;
}

/** A return to the supplier, as GET /compras/:id/devoluciones lists it. */
export interface SupplierReturn {
  id: string;
  motivo: string;
  importe: string | null;
  fecha: string;
  DevolucionProveedorItem: Array<{ productoId: string; cantidad: string; costoUnitario: string }>;
}

/** BR-PROC-033: a cheque or a transfer carries its number. */
export const needsReference = (method: string) => method === 'CHEQUE' || method === 'TRANSFERENCIA';

type Parsed<T> = { ok: true; body: T } | { ok: false; message: string };

/**
 * PROC-V12: the payment form, checked as the API does: 0 < amount ≤ what is owed, one of the four
 * methods, and the number of a cheque or transfer.
 */
export function paymentFrom(
  form: FormData,
  owed: number,
): Parsed<{ monto: number; medio: PaymentMethod; referencia?: string; notas?: string; idempotencyKey?: string }> {
  const amount = parseArsNumber(form.get('monto'));
  if (amount === null || Number.isNaN(amount) || amount <= 0) return { ok: false, message: 'Escribí cuánto pagás.' };
  const rounded = Math.round(amount * 100) / 100;
  if (rounded > owed + 0.001) return { ok: false, message: 'El pago supera lo que se debe de esta compra.' };
  const medio = String(form.get('medio') ?? '');
  if (!PAYMENT_METHODS.some((m) => m.value === medio)) return { ok: false, message: 'Elegí cómo pagás.' };
  const referencia = String(form.get('referencia') ?? '').trim();
  if (needsReference(medio) && !referencia) {
    return { ok: false, message: medio === 'CHEQUE' ? 'Escribí el número de cheque.' : 'Escribí el número de operación de la transferencia.' };
  }
  const notas = String(form.get('notas') ?? '').trim();
  const key = String(form.get('idempotencyKey') ?? '').trim();
  return {
    ok: true,
    body: {
      monto: rounded,
      medio: medio as PaymentMethod,
      ...(referencia ? { referencia } : {}),
      ...(notas ? { notas } : {}),
      ...(key ? { idempotencyKey: key } : {}),
    },
  };
}

/** PROC-V13: what can still go back to the supplier, per product of the order. */
export interface ReturnableLine {
  productoId: string;
  recibido: number;
  devuelto: number;
  disponible: number;
  costo: number;
}

/** Received minus already returned, per product; products that never arrived are left out. */
export function returnableLines(purchase: Pick<Purchase, 'CompraItem'>, returns: ReadonlyArray<Pick<SupplierReturn, 'DevolucionProveedorItem'>>): ReturnableLine[] {
  const returned = new Map<string, number>();
  for (const r of returns) {
    for (const item of r.DevolucionProveedorItem) {
      returned.set(item.productoId, (returned.get(item.productoId) ?? 0) + Number(item.cantidad));
    }
  }
  const lines = new Map<string, ReturnableLine>();
  for (const item of purchase.CompraItem) {
    const received = Number(item.cantidadRecibida);
    if (!(received > 0)) continue;
    const line = lines.get(item.productoId);
    if (line) {
      line.recibido += received;
      continue;
    }
    lines.set(item.productoId, { productoId: item.productoId, recibido: received, devuelto: 0, disponible: 0, costo: Number(item.costoUnitario) });
  }
  for (const line of lines.values()) {
    line.devuelto = returned.get(line.productoId) ?? 0;
    line.disponible = Math.max(line.recibido - line.devuelto, 0);
  }
  return [...lines.values()];
}

/**
 * PROC-V13: the return form (productoId[], cantidad[] per line, motivo). The lot is left to the
 * API, which takes this order's lot that expires first; the saldo drops at the line's cost.
 */
export function returnFrom(
  form: FormData,
  lines: readonly ReturnableLine[],
): Parsed<{ motivo: string; items: Array<{ productoId: string; cantidad: number; costoUnitario: number }>; idempotencyKey?: string }> {
  const motivo = String(form.get('motivo') ?? '').trim();
  if (motivo.length < 3) return { ok: false, message: 'Escribí por qué lo devolvés (al menos 3 letras).' };
  const ids = form.getAll('productoId').map(String);
  const quantities = form.getAll('cantidad');
  const items = [];
  for (let i = 0; i < ids.length; i++) {
    const amount = parseArsNumber(quantities[i]);
    if (amount === null || amount === 0) continue;
    if (Number.isNaN(amount) || amount < 0) return { ok: false, message: 'Las cantidades a devolver tienen que ser números positivos.' };
    const line = lines.find((l) => l.productoId === ids[i]);
    if (!line) return { ok: false, message: 'Ese producto no es de esta compra.' };
    if (amount > line.disponible) return { ok: false, message: `Podés devolver hasta ${line.disponible} de ese producto.` };
    items.push({ productoId: line.productoId, cantidad: amount, costoUnitario: line.costo });
  }
  if (items.length === 0) return { ok: false, message: 'Escribí cuánto devolvés de al menos un producto.' };
  const key = String(form.get('idempotencyKey') ?? '').trim();
  return { ok: true, body: { motivo, items, ...(key ? { idempotencyKey: key } : {}) } };
}

/** What a return takes off the debt: quantity × the line's cost (D-PROC-08). */
export const returnValue = (items: ReadonlyArray<{ cantidad: number; costoUnitario: number }>) =>
  Math.round(items.reduce((sum, i) => sum + i.cantidad * i.costoUnitario, 0) * 100) / 100;
