/** D-PAY-05 A + D-PAY-13 A — one row of the refunds tray, as GET /cobros/reembolsos returns it. */
export interface RefundRow {
  origen: 'devolucion' | 'pedido';
  id: string;
  monto: string;
  medio: string | null;
  estado: string;
  accion: 'manual' | 'reintentar' | null;
  motivo: string | null;
  intentos: number;
  referencia: string | null;
  numero: number | null;
  origenId: string;
  createdAt: string;
  resueltoAt: string | null;
}

export type RefundView = 'pendientes' | 'hechos';

export const refundView = (value: string | null): RefundView => (value === 'hechos' ? 'hechos' : 'pendientes');

/** What the refund is for, and where it lives in the panel. */
export function refundSource(r: Pick<RefundRow, 'origen' | 'numero' | 'origenId'>): { label: string; to: string } {
  if (r.origen === 'pedido') return { label: r.numero ? `Pedido N.º ${r.numero}` : 'Pedido', to: `/panel/pedidos/${r.origenId}` };
  return { label: r.numero ? `Devolución N.º ${r.numero}` : 'Devolución', to: `/panel/devoluciones/${r.origenId}` };
}

/** The state as the team reads it. */
export function refundStateLabel(r: Pick<RefundRow, 'estado' | 'accion'>): { label: string; tone: string } {
  if (r.accion === 'manual') return { label: 'Para devolver a mano', tone: 'warning' };
  if (r.accion === 'reintentar') return { label: 'Mercado Pago no pudo', tone: 'danger' };
  if (r.estado === 'PENDIENTE') return { label: 'En curso', tone: 'warning' };
  return { label: 'Hecho', tone: 'success' };
}

/** The operation number typed in the confirmation form: 3 to 100 characters. */
export function refundReference(form: FormData): { ok: true; referencia: string; nota?: string } | { ok: false; message: string } {
  const referencia = String(form.get('referencia') ?? '').trim();
  const nota = String(form.get('nota') ?? '').trim();
  if (referencia.length < 3) return { ok: false, message: 'Cargá el N.º de operación con el que devolviste la plata.' };
  if (referencia.length > 100) return { ok: false, message: 'El N.º de operación es demasiado largo (máximo 100 caracteres).' };
  if (nota.length > 300) return { ok: false, message: 'La nota es demasiado larga (máximo 300 caracteres).' };
  return { ok: true, referencia, ...(nota ? { nota } : {}) };
}

export const REFUND_ERRORS: Record<string, string> = {
  REEMBOLSO_YA_RESUELTO: 'Ese reembolso ya estaba resuelto. Actualizamos la lista.',
  REEMBOLSO_NO_ENCONTRADO: 'Ese reembolso no existe.',
};
