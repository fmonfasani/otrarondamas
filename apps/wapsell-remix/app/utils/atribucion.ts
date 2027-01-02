import { matchesSearch, type Page } from './panel-list';

/** SSD-ATR-001 — a creator's code in a business, as the panel and the creator see it. */
export type CodeState = 'PROPUESTO' | 'ACTIVO' | 'PAUSADO' | 'BAJA';

export const CODE_STATES: Record<CodeState, { label: string; tone: string }> = {
  PROPUESTO: { label: 'Espera que lo acepte', tone: 'warning' },
  ACTIVO: { label: 'Activo', tone: 'success' },
  PAUSADO: { label: 'Pausado', tone: 'muted' },
  BAJA: { label: 'Dado de baja', tone: 'muted' },
};
export const codeState = (estado: string) => CODE_STATES[estado as CodeState] ?? { label: estado, tone: 'muted' };

export const RECORD_STATES: Record<string, { label: string; tone: string }> = {
  VIGENTE: { label: 'Vigente', tone: 'success' },
  REVERTIDA: { label: 'Revertida', tone: 'muted' },
};
export const recordState = (estado: string) => RECORD_STATES[estado] ?? { label: estado, tone: 'muted' };

/** What the business may do with a code in each state; the API checks it again. */
export function movesOf(estado: string): Array<{ accion: 'pausar' | 'activar' | 'baja'; label: string }> {
  const end = { accion: 'baja' as const, label: 'Dar de baja' };
  if (estado === 'ACTIVO') return [{ accion: 'pausar', label: 'Pausar' }, end];
  if (estado === 'PAUSADO') return [{ accion: 'activar', label: 'Activar' }, end];
  return estado === 'PROPUESTO' ? [end] : [];
}

/** A code out of the creator's @alias: «@juana.cocina» → «JUANACOCINA». */
export function suggestedCode(alias: string): string {
  const code = alias
    .normalize('NFD')
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()
    .slice(0, 20);
  return code.length >= 3 || !code ? code : `${code}10`;
}

/** The link the creator shares. */
export const creatorLink = (site: string, slug: string, codigo: string) => `${site}/tienda/${slug}?ref=${encodeURIComponent(codigo)}`;

/** The codes that match the search box and the state chosen. */
export function filterCodes<T extends { codigo: string; alias: string | null; estado: string }>(codes: readonly T[], q: string, estado: string): T[] {
  const text = q.trim().replace(/^@/, '');
  return codes.filter((c) => (!estado || c.estado === estado) && matchesSearch(text, c.codigo, c.alias));
}

/** The panel's page out of one the API already cut. */
export function apiPage<T>(rows: T[], total: number, page: number, size: number): Page<T> {
  const from = rows.length === 0 ? 0 : (page - 1) * size + 1;
  return { rows, page, pages: Math.max(1, Math.ceil(total / size)), total, from, to: rows.length === 0 ? 0 : from + rows.length - 1 };
}

/** A code with many sales voided or returned in the last 30 days (§28.D). */
export type CodeAlert = { id: string; codigo: string; ventas: number; revertidas: number; porcentaje: number };
export const alertText = (a: CodeAlert) => `${a.revertidas} de sus ${a.ventas} ventas de los últimos 30 días (${a.porcentaje}%) se anularon o devolvieron.`;
