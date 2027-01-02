/**
 * SSD-CRE-001 PR 4 — what the creator's chat screens need besides the API: the list's tabs and
 * search, the preview of the last message, how an attachment shows, and the mute choices.
 * Pure functions, tested in tests/creator-chat.test.ts.
 */

export type CreatorChatRow = {
  id: string;
  negocio: { nombre: string; slug: string };
  /** SSD-COL-001: the campaign the chat is about; null in the general one. */
  campana?: string | null;
  ultimoMensaje: { tipo: string; texto: string | null; fecha: string; mio: boolean } | null;
  sinLeer: number;
  actualizado: string;
  fijado: boolean;
  archivado: boolean;
  silenciadoHasta: string | null;
  /** OR-B4-065: the creator blocked that business. */
  bloqueada?: boolean;
};

export type CreatorAttachment = { id: string; mimeType: string; filename: string };

export type CreatorMessage = {
  id: string;
  type: string;
  content: string | null;
  createdAt: string;
  sequence: string;
  mio: boolean;
  autor: 'YO' | 'NEGOCIO';
  destacado?: boolean;
  /** Counts and «mine» only: who else reacted stays inside the business. */
  reacciones?: { emoji: string; cantidad: number; mia: boolean }[];
  aviso?: boolean;
  adjuntos?: CreatorAttachment[];
};

export const CREATOR_CHAT_TABS = [
  ['todos', 'Todos'],
  ['no-leidos', 'No leídos'],
  ['archivados', 'Archivados'],
  ['destacados', 'Destacados'],
] as const;

export type CreatorChatTab = (typeof CREATOR_CHAT_TABS)[number][0];

export function creatorTabOf(raw: string | null): CreatorChatTab {
  return CREATOR_CHAT_TABS.some(([key]) => key === raw) ? (raw as CreatorChatTab) : 'todos';
}

/** «Kiosco · Verano»: the business, and the campaign when the chat is about one. */
export const creatorChatName = (row: Pick<CreatorChatRow, 'negocio' | 'campana'>) =>
  row.campana ? `${row.negocio.nombre} · ${row.campana}` : row.negocio.nombre;

/** «Todos» hides archived chats, like WhatsApp; the search looks at the name it shows. */
export function filterCreatorChats(rows: CreatorChatRow[], tab: CreatorChatTab, q: string) {
  const term = q.trim().toLocaleLowerCase('es');
  return rows.filter((row) => {
    if (tab === 'archivados' ? !row.archivado : row.archivado) return false;
    if (tab === 'no-leidos' && row.sinLeer === 0) return false;
    return !term || creatorChatName(row).toLocaleLowerCase('es').includes(term);
  });
}

const KIND_LABEL: Record<string, string> = {
  IMAGE: '📷 Foto',
  VOICE: '🎤 Nota de voz',
  FILE: '📎 Archivo',
  POLL: '📊 Encuesta',
};

/** One line for the list: the text, or what kind of message it was. */
export function creatorPreview(row: Pick<CreatorChatRow, 'ultimoMensaje'>): string {
  const last = row.ultimoMensaje;
  if (!last) return 'Todavía no hay mensajes';
  const label = KIND_LABEL[last.tipo];
  if (label && last.tipo !== 'POLL') return label;
  if (last.tipo === 'POLL') return `${KIND_LABEL.POLL}: ${last.texto ?? ''}`.trim();
  return last.texto ?? '';
}

export type AttachmentView = 'imagen' | 'video' | 'audio' | 'archivo' | 'tarjeta';

/** Order and product cards are data, not files: they are not downloaded here. */
export function attachmentView(mimeType: string): AttachmentView {
  if (mimeType.startsWith('application/vnd.wapsell')) return 'tarjeta';
  if (mimeType.startsWith('image/')) return 'imagen';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  return 'archivo';
}

export const MUTE_CHOICES = [
  ['8h', '8 horas', 8 * 3600_000],
  ['1s', '1 semana', 7 * 24 * 3600_000],
  ['siempre', 'Siempre', 10 * 365 * 24 * 3600_000],
] as const;

/** The ISO date until which the chat stays silent, or null for an unknown choice. */
export function muteUntil(choice: string, now = Date.now()): string | null {
  const found = MUTE_CHOICES.find(([key]) => key === choice);
  return found ? new Date(now + found[2]).toISOString() : null;
}

/** «hasta el 25/12 a las 10:30», or «para siempre» for the long choice. */
export function mutedLabel(until: string | null, now = Date.now()): string | null {
  if (!until) return null;
  const at = new Date(until);
  if (Number.isNaN(at.getTime()) || at.getTime() <= now) return null;
  if (at.getTime() - now > 365 * 24 * 3600_000) return 'Silenciado';
  const day = at.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  const time = at.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  return `Silenciado hasta el ${day} a las ${time}`;
}
