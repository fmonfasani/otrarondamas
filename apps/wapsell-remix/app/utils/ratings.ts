/** P04-V05 — ratings of delivered orders (1–5 stars, an optional comment). */
export type OrderRating = { estrellas: number; comentario: string | null; createdAt: string };

export type StoreRatings = {
  promedio: number | null;
  cantidad: number;
  recientes: Array<{ id: string; estrellas: number; comentario: string | null; createdAt: string; nombre: string }>;
};

export const STAR_LABELS = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'] as const;
export const MAX_COMMENT = 500;

/** Reads the stars a form sent: an integer 1–5, or null. */
export function starsFrom(raw: FormDataEntryValue | null): number | null {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

/** «4,3 · 12 opiniones», or null with none yet. */
export function ratingsHeadline(r: Pick<StoreRatings, 'promedio' | 'cantidad'>): string | null {
  if (!r.cantidad || r.promedio === null) return null;
  const avg = r.promedio.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${avg} · ${r.cantidad === 1 ? '1 opinión' : `${r.cantidad} opiniones`}`;
}

export const starsText = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
