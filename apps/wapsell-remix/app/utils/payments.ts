import { methodName } from './reports';

/** D-PAY-11 — the Cobros screens: one payment as GET /cobros/movimientos returns it. */
export interface PaymentRow {
  id: string;
  medio: string;
  monto: string;
  estado: string;
  referencia: string | null;
  createdAt: string;
  ventaId: string | null;
  pedidoId: string | null;
  deudaId: string | null;
  ventaNumero: number | null;
  pedidoNumero: number | null;
}

export interface PaymentsPage {
  desde: string;
  hasta: string;
  page: number;
  pageSize: number;
  total: number;
  data: PaymentRow[];
  totalesPorMedio: Array<{ medio: string; cantidad: number; monto: string }>;
}

export interface PaymentDetail extends PaymentRow {
  montoRecibido: string | null;
  vuelto: string | null;
  updatedAt: string;
  reembolsos: Array<{ id: string; monto: string; estado: string; motivo: string | null; createdAt: string }>;
}

export const PAYMENT_STATE_LABELS: Record<string, { label: string; tone: string }> = {
  APROBADO: { label: 'Aprobado', tone: 'success' },
  PENDIENTE: { label: 'Pendiente', tone: 'warning' },
  EN_PROCESO: { label: 'En proceso', tone: 'warning' },
  RECHAZADO: { label: 'Rechazado', tone: 'danger' },
  CANCELADO: { label: 'Cancelado', tone: 'muted' },
  REEMBOLSADO_PARCIAL: { label: 'Reembolsado en parte', tone: 'muted' },
  REEMBOLSADO_TOTAL: { label: 'Reembolsado', tone: 'muted' },
};

export const paymentState = (estado: string) => PAYMENT_STATE_LABELS[estado] ?? { label: estado, tone: 'muted' };

export const PAYMENT_METHOD_FILTERS = [
  { value: '', label: 'Todos los medios' },
  { value: 'efectivo', label: methodName('efectivo') },
  { value: 'transferencia', label: methodName('transferencia') },
  { value: 'QR', label: methodName('QR') },
  { value: 'tarjeta_debito', label: methodName('tarjeta_debito') },
  { value: 'tarjeta_credito', label: methodName('tarjeta_credito') },
  { value: 'MERCADOPAGO', label: 'Mercado Pago' },
  { value: 'cambio', label: 'Crédito de una devolución' },
];

export const PAYMENT_STATE_FILTERS = [{ value: '', label: 'Todos los estados' }].concat(
  Object.entries(PAYMENT_STATE_LABELS).map(([value, s]) => ({ value, label: s.label })),
);

/** What the payment was for: the sale, the store order or a customer's debt. */
export function paymentOrigin(p: Pick<PaymentRow, 'ventaId' | 'ventaNumero' | 'pedidoId' | 'pedidoNumero' | 'deudaId'>): {
  label: string;
  to: string | null;
} {
  if (p.ventaId) return { label: p.ventaNumero ? `Venta N.º ${p.ventaNumero}` : 'Venta', to: `/panel/ventas/${p.ventaId}` };
  if (p.pedidoId) return { label: p.pedidoNumero ? `Pedido N.º ${p.pedidoNumero}` : 'Pedido', to: `/panel/pedidos/${p.pedidoId}` };
  if (p.deudaId) return { label: 'Cuenta corriente', to: null };
  return { label: '—', to: null };
}

/** The API query for the list, from the page's URL: only known filters pass. */
export function paymentsQuery(params: URLSearchParams, desde: string, hasta: string, pageSize: number): URLSearchParams {
  const query = new URLSearchParams({ desde, hasta, pageSize: String(pageSize) });
  const medio = params.get('medio') ?? '';
  const estado = params.get('estado') ?? '';
  if (PAYMENT_METHOD_FILTERS.some((m) => m.value && m.value === medio)) query.set('medio', medio);
  if (PAYMENT_STATE_FILTERS.some((s) => s.value && s.value === estado)) query.set('estado', estado);
  const page = Number(params.get('pagina') ?? 1);
  query.set('page', String(Number.isInteger(page) && page > 0 ? page : 1));
  return query;
}

/** Approved total of the period, all methods together. */
export const approvedTotal = (totals: PaymentsPage['totalesPorMedio']) =>
  Math.round(totals.reduce((sum, t) => sum + Number(t.monto), 0) * 100) / 100;
