/** OR-B4-060 C3 (Owner 2026-12-03) — «Pedidos a Wapsell»: shared labels for the panel and the admin. */

export interface PedidoWapsell {
  id: string;
  tipo: string;
  asunto: string;
  detalle: string;
  estado: string;
  respuesta: string | null;
  createdAt: string;
  updatedAt: string;
  cerradoAt: string | null;
  atendidoPor?: string | null;
  negocio?: { nombre: string; slug: string };
  businessId?: string;
}

export const PEDIDO_TIPOS = [
  { value: 'CAMBIO_ROL', label: 'Cambiar lo que puede hacer un rol' },
  { value: 'ROL_NUEVO', label: 'Un rol nuevo para mi negocio' },
  { value: 'OTRO', label: 'Otra cosa' },
] as const;

export const PEDIDO_ESTADOS: Record<string, { label: string; tone: string }> = {
  ABIERTO: { label: 'Recibido', tone: 'warning' },
  EN_CURSO: { label: 'En curso', tone: 'secondary' },
  RESUELTO: { label: 'Resuelto', tone: 'success' },
  RECHAZADO: { label: 'No se pudo hacer', tone: 'danger' },
};

export const tipoLabel = (tipo: string) =>
  PEDIDO_TIPOS.find((t) => t.value === tipo)?.label ?? tipo;

export const estadoOf = (estado: string) =>
  PEDIDO_ESTADOS[estado] ?? { label: estado, tone: 'muted' };

/** What Wapsell can move a request to (mirrors the API: forward only, closed is final). */
export function nextStates(estado: string): string[] {
  if (estado === 'ABIERTO') return ['EN_CURSO', 'RESUELTO', 'RECHAZADO'];
  if (estado === 'EN_CURSO') return ['RESUELTO', 'RECHAZADO'];
  return [];
}

/** Validates the Owner's form before calling the API (same limits as the DTO). */
export function pedidoFrom(form: FormData) {
  const tipo = String(form.get('tipo') ?? '');
  const asunto = String(form.get('asunto') ?? '').trim();
  const detalle = String(form.get('detalle') ?? '').trim();
  if (!PEDIDO_TIPOS.some((t) => t.value === tipo))
    return { ok: false as const, message: 'Elegí qué necesitás.' };
  if (asunto.length < 5)
    return { ok: false as const, message: 'Poné un título de al menos 5 letras.' };
  if (detalle.length < 10) {
    return { ok: false as const, message: 'Contanos un poco más (al menos 10 letras).' };
  }
  return {
    ok: true as const,
    body: { tipo, asunto: asunto.slice(0, 120), detalle: detalle.slice(0, 2000) },
  };
}
