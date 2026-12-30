/**
 * D-PAY-22..27 (SPEC-PAY-001 §37.5) — paying a store order by bank transfer: what the customer's
 * checkout says (GET /:slug/tienda/mis-checkouts/:id), and what the team sees to confirm
 * (GET /cobros/transferencias). Pure, so the pages and the tests share it.
 */

export type PaymentMethod = 'MERCADOPAGO' | 'transferencia';

export interface TransferAccount {
  alias: string;
  cbu: string;
  titular: string;
}

export interface CheckoutStatus {
  id: string;
  /** PENDIENTE, ESPERA_TRANSFERENCIA, PAGADO, VENCIDO or TRANSFERENCIA_RECHAZADA (see transferStep). */
  estado: string;
  medioPago: PaymentMethod;
  total: string;
  costoEnvio: string;
  venceAt: string;
  confirmarAntes: string | null;
  avisadaAt: string | null;
  referencia: string | null;
  conComprobante: boolean;
  pedidoId: string | null;
  cuenta: TransferAccount | null;
}

export interface PendingTransfer {
  id: string;
  cliente: string;
  monto: number;
  tipoEntrega: string;
  productos: Array<{ nombre: string; cantidad: number }>;
  avisadaAt: string;
  confirmarAntes: string;
  referencia: string | null;
  conComprobante: boolean;
}

/** The method the customer picked: transfer when they chose it, otherwise Mercado Pago. */
export const paymentMethodOf = (value: FormDataEntryValue | null): PaymentMethod =>
  value === 'transferencia' ? 'transferencia' : 'MERCADOPAGO';

/** Which ways to pay the store offers, in the order the cart shows them. */
export function paymentMethods(store: { pagosOnline?: boolean; transferencia?: boolean }): PaymentMethod[] {
  return [...(store.pagosOnline ? (['MERCADOPAGO'] as const) : []), ...(store.transferencia ? (['transferencia'] as const) : [])];
}

/** A CBU/CVU as the banks print it: the 8-digit block, then the 14-digit block. */
export const cbuText = (cbu: string) => (cbu.length === 22 ? `${cbu.slice(0, 8)} ${cbu.slice(8)}` : cbu);

/** Whole minutes left until a moment (never negative). */
export const minutesLeft = (until: string | null, now = Date.now()) =>
  until ? Math.max(0, Math.ceil((new Date(until).getTime() - now) / 60_000)) : 0;

export type TransferStep =
  | { kind: 'pagar'; cuenta: TransferAccount; minutos: number }
  | { kind: 'esperando'; minutos: number }
  | { kind: 'pagado'; pedidoId: string | null }
  | { kind: 'rechazada' }
  | { kind: 'vencido' }
  | { kind: 'mercadopago' };

/** Where the customer's transfer stands, from their checkout. */
export function transferStep(checkout: CheckoutStatus, now = Date.now()): TransferStep {
  if (checkout.medioPago !== 'transferencia') return { kind: 'mercadopago' };
  if (checkout.estado === 'PAGADO') return { kind: 'pagado', pedidoId: checkout.pedidoId };
  if (checkout.estado === 'TRANSFERENCIA_RECHAZADA') return { kind: 'rechazada' };
  if (checkout.estado === 'ESPERA_TRANSFERENCIA') {
    const minutos = minutesLeft(checkout.confirmarAntes, now);
    return minutos > 0 ? { kind: 'esperando', minutos } : { kind: 'vencido' };
  }
  if (checkout.estado === 'PENDIENTE' && checkout.cuenta) {
    const minutos = minutesLeft(checkout.venceAt, now);
    if (minutos > 0) return { kind: 'pagar', cuenta: checkout.cuenta, minutos };
  }
  return { kind: 'vencido' };
}

/** The amount to transfer: products and delivery. */
export const amountToTransfer = (checkout: Pick<CheckoutStatus, 'total' | 'costoEnvio'>) =>
  Number(checkout.total || 0) + Number(checkout.costoEnvio || 0);

/** The receipt the customer attached, if any: a photo, at most 5 MB (the API checks it again). */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export function receiptProblem(file: File | null): string | null {
  if (!file || file.size === 0) return null;
  if (file.size > RECEIPT_MAX_BYTES) return 'El comprobante puede pesar hasta 5 MB.';
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return 'El comprobante tiene que ser una foto (JPG, PNG o WebP).';
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «transferencia:<checkout>» after signing in: only a checkout id, never a URL from the request. */
export function checkoutToTransfer(volver: string | null): string | null {
  const id = /^transferencia:(.+)$/.exec(volver ?? '')?.[1] ?? '';
  return UUID.test(id) ? id : null;
}

export const isCheckoutId = (value: string | undefined) => UUID.test(value ?? '');
