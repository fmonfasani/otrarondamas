import type { Brand } from '~/utils/marca';

/** P04-V02 — one row of GET /auth/comprador/chats. */
export type InboxRow = {
  tienda: { nombre: string; slug: string; marca: Brand };
  ultimo: { texto: string; mio: boolean; tipo: string; at: string } | null;
  noLeidos: number;
  pedido: { id: string; numero: number | null; estado: string } | null;
  /** OR-B4-065: the person blocked that store. */
  bloqueada?: boolean;
};

export const INBOX_TABS = [
  ['todos', 'Todos'],
  ['pedidos', 'Pedidos'],
  ['no-leidos', 'No leídos'],
] as const;
export type InboxTab = (typeof INBOX_TABS)[number][0];

export const inboxTabOf = (raw: string | null): InboxTab => (INBOX_TABS.some(([k]) => k === raw) ? (raw as InboxTab) : 'todos');

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** The rows of a tab that match the search (store name or last message). */
export function filterInbox(rows: readonly InboxRow[], tab: InboxTab, q: string): InboxRow[] {
  const words = fold(q.trim()).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (tab === 'pedidos' && !r.pedido) return false;
    if (tab === 'no-leidos' && r.noLeidos === 0) return false;
    const text = fold(`${r.tienda.nombre} ${r.ultimo?.texto ?? ''}`);
    return words.every((w) => text.includes(w));
  });
}

/** What the row says when the last message has no text (a photo, a product, a file). */
export function previewOf(r: InboxRow): string {
  if (!r.ultimo) return r.pedido ? 'Tenés un pedido en curso' : 'Todavía no hay mensajes';
  if (r.ultimo.texto) return r.ultimo.texto;
  const kind: Record<string, string> = { IMAGE: 'Foto', FILE: 'Archivo', AUDIO: 'Audio', PRODUCT: 'Producto' };
  return kind[r.ultimo.tipo] ?? 'Mensaje';
}

/** 10:24 today, «Ayer», the weekday this week, else the date — like a phone's chat list. */
export function inboxTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return at.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (days === 1) return 'Ayer';
  if (days < 7) {
    const name = at.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return at.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}
