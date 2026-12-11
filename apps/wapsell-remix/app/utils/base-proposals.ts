/** F1e E5 — a business's proposal of one of its products for Wapsell's base catalogs. */
export type BaseProposal = {
  id: string;
  productoId: string;
  datos: { nombre: string; marca: string | null; gtin: string | null; categoria: string; presentaciones: Array<{ nombre: string }> };
  comentario: string | null;
  estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  motivo: string | null;
  revisadaAt: string | null;
  createdAt: string;
};

const STATUS: Record<BaseProposal['estado'], { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  PENDIENTE: { label: 'Esperando revisión de Wapsell', tone: 'warning' },
  APROBADA: { label: 'Aprobada', tone: 'success' },
  RECHAZADA: { label: 'Rechazada', tone: 'danger' },
};

export const proposalStatus = (estado: BaseProposal['estado']) => STATUS[estado];

/** One line describing what was proposed: name, brand, barcode and packs. */
export function proposalSummary(datos: BaseProposal['datos']): string {
  const parts = [datos.nombre];
  if (datos.marca) parts.push(datos.marca);
  if (datos.gtin) parts.push(`código ${datos.gtin}`);
  if (datos.presentaciones.length) parts.push(datos.presentaciones.map((p) => p.nombre).join(', '));
  return parts.join(' · ');
}

/** The form fields of a proposal, checked before reaching the API. */
export function proposalPayload(form: FormData): { ok: true; body: { productoId: string; comentario?: string } } | { ok: false; message: string } {
  const productoId = String(form.get('productoId') ?? '').trim();
  if (!productoId) return { ok: false, message: 'Elegí el producto a proponer.' };
  const comentario = String(form.get('comentario') ?? '').trim();
  if (comentario.length > 500) return { ok: false, message: 'El comentario puede tener hasta 500 caracteres.' };
  return { ok: true, body: comentario ? { productoId, comentario } : { productoId } };
}
