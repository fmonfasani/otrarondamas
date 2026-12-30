/** SSD-MAIL-001 — the platform's own mail as Plataforma · Correo reads it (/platform-admin/correo). */

export type Mailbox = { id: string; direccion: string; activo: boolean; firma?: string | null; createdAt: string };

export type ThreadSummary = {
  hiloId: string;
  mensajeId: string;
  buzonId: string;
  asunto: string;
  de: string;
  para?: string[];
  ultimo: string;
  cantidad: number;
  noLeidos: number;
  conAdjuntos: boolean;
  estado: MailState;
  /** Borradores and Programados: when it goes out, and why it could not. */
  programadoPara?: string | null;
  errorMensaje?: string | null;
  /** SSD-MAIL-001 v0.10 (D-MAIL-17 A): the ids of the thread's labels. */
  etiquetas?: string[];
};

export type MailState = 'RECIBIDO' | 'LISTO' | 'ERROR' | 'BORRADOR' | 'PROGRAMADO' | 'ENVIANDO';

/** A draft or a scheduled mail, as the editor opens it. */
export type Draft = {
  id: string;
  buzonId: string;
  estado: 'BORRADOR' | 'PROGRAMADO';
  para: string[];
  cc: string[] | null;
  cco: string[] | null;
  asunto: string;
  html: string | null;
  respuesta: boolean;
  programadoPara: string | null;
  errorMensaje: string | null;
  /** v0.6: the files kept with the draft. */
  adjuntos: DraftFile[];
};

export type DraftFile = { id: string; nombre: string; tamano: number };

/** SSD-MAIL-001 v0.6 — files sent with a mail (the API checks them again). */
export const OUTGOING_FILES_MAX = 10;
export const OUTGOING_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const OUTGOING_TOTAL_MAX_BYTES = 20 * 1024 * 1024;

/** The files picked in a form: an empty picker still sends one nameless, empty file. */
export function pickedFiles(form: FormData, name = 'adjuntos'): File[] {
  return form.getAll(name).filter((value): value is File => value instanceof File && value.size > 0 && value.name !== '');
}

/** The kept files ticked to take out. */
export function filesToRemove(form: FormData): string[] {
  return form.getAll('quitar').filter((value): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value));
}

/** Why the picked files cannot go, before they travel to the API; null when they can. */
export function filesProblem(picked: { size: number }[], kept: DraftFile[]): string | null {
  if (picked.length + kept.length > OUTGOING_FILES_MAX) return `Podés adjuntar ${OUTGOING_FILES_MAX} archivos como máximo.`;
  if (picked.some((file) => file.size > OUTGOING_FILE_MAX_BYTES)) return 'Cada archivo puede pesar hasta 10 MB.';
  const total = [...picked.map((file) => file.size), ...kept.map((file) => file.tamano)].reduce((sum, size) => sum + size, 0);
  if (total > OUTGOING_TOTAL_MAX_BYTES) return 'Entre todos, los adjuntos no pueden pasar de 20 MB.';
  return null;
}

export type MailAttachment = { id: string; nombre: string; tipo: string; tamano: number; inline: boolean; disponible: boolean };

export type Mail = {
  id: string;
  sentido: 'ENTRANTE' | 'SALIENTE';
  estado: 'RECIBIDO' | 'LISTO' | 'ERROR';
  de: string;
  para: string[];
  cc: string[] | null;
  cco?: string[] | null;
  asunto: string;
  texto: string | null;
  html: string | null;
  autenticacion: { spf?: string; dkim?: string; dmarc?: string } | null;
  recibidoEn: string;
  leidoEn: string | null;
  archivadoEn: string | null;
  /** D-MAIL-16 A: in Papelera since then. */
  eliminadoEn?: string | null;
  adjuntos: MailAttachment[];
};

export type Thread = { buzon: { id: string; direccion: string; firma?: string | null } | null; hiloId: string; etiquetas?: string[]; mensajes: Mail[] };

/** SSD-MAIL-001 v0.10 (D-MAIL-17 A) — a label of the administrator, for all their mailboxes. */
export type MailLabel = { id: string; nombre: string; color: string };

/** D-MAIL-18 — what a filter looks at and what it does. */
export type MailFilterRule = {
  id: string;
  buzonId: string | null;
  campo: 'DE' | 'PARA' | 'ASUNTO';
  contiene: string;
  etiquetaId: string | null;
  archivar: boolean;
  marcarLeido: boolean;
  papelera: boolean;
};

/** The colors a label can have, as the design system paints them. */
export const LABEL_COLORS: [string, string, string][] = [
  ['gris', 'Gris', 'var(--text-secondary)'],
  ['rojo', 'Rojo', 'var(--status-danger-strong)'],
  ['naranja', 'Naranja', 'var(--status-warning-fg)'],
  ['amarillo', 'Amarillo', 'var(--status-warning-strong)'],
  ['verde', 'Verde', 'var(--status-success-strong)'],
  ['azul', 'Azul', 'var(--status-info-strong)'],
  ['violeta', 'Violeta', 'var(--brand-accent)'],
];

export const labelColor = (color: string) => LABEL_COLORS.find(([key]) => key === color)?.[2] ?? 'var(--text-secondary)';

/** The labels of a thread, by name, in the order of the administrator's list. */
export const labelsOf = (ids: string[] | undefined, all: MailLabel[]) => all.filter((label) => (ids ?? []).includes(label.id));

const FIELD_TEXT = { DE: 'el remitente', PARA: 'el destinatario', ASUNTO: 'el asunto' } as const;

/** «Si el remitente contiene “x”: etiqueta Proveedores, archivar.» */
export function filterText(filter: MailFilterRule, labels: MailLabel[], mailbox: string | null): string {
  const does = [
    filter.etiquetaId ? `etiqueta ${labels.find((l) => l.id === filter.etiquetaId)?.nombre ?? '(borrada)'}` : null,
    filter.archivar ? 'archivar' : null,
    filter.marcarLeido ? 'marcar como leído' : null,
    filter.papelera ? 'mandar a Papelera' : null,
  ].filter(Boolean);
  const where = mailbox ? ` (en ${mailbox})` : '';
  return `Si ${FIELD_TEXT[filter.campo]} contiene «${filter.contiene}»${where}: ${does.join(', ') || 'nada'}.`;
}

export const MAIL_TABS = [
  ['entrada', 'Recibidos'],
  ['enviados', 'Enviados'],
  ['borradores', 'Borradores'],
  ['programados', 'Programados'],
  ['archivo', 'Archivados'],
  ['papelera', 'Papelera'],
] as const;
export type MailTab = (typeof MAIL_TABS)[number][0];

export const mailTabOf = (value: string | null): MailTab => MAIL_TABS.find(([key]) => key === value)?.[0] ?? 'entrada';

/** The folder each tab asks the API for. */
const FOLDER_OF: Record<Exclude<MailTab, 'archivo'>, string> = {
  entrada: 'recibidos',
  enviados: 'enviados',
  borradores: 'borradores',
  programados: 'programados',
  papelera: 'papelera',
};

/** Drafts and scheduled mails open in the editor, not as a thread. */
export const opensInEditor = (tab: MailTab) => tab === 'borradores' || tab === 'programados';

/** What the API takes as the inbox query: every folder but Archivados is the mails not archived. */
export function inboxQuery(params: URLSearchParams): string {
  const query = new URLSearchParams();
  const tab = mailTabOf(params.get('ver'));
  if (tab === 'archivo') query.set('archivados', '1');
  else query.set('carpeta', FOLDER_OF[tab]);
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  if (q) query.set('q', q);
  const label = params.get('etiqueta') ?? '';
  if (/^[0-9a-f-]{36}$/i.test(label)) query.set('etiqueta', label);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** «3 KB», «1,2 MB»: an attachment's size for people. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** What a mail still being fetched, or one that could not be, says instead of its body. */
export function pendingText(mail: Pick<Mail, 'estado'>): string | null {
  if (mail.estado === 'RECIBIDO') return 'Llegó y estamos trayendo el contenido. Volvé a mirar en un minuto.';
  if (mail.estado === 'ERROR') return 'No pudimos traer el contenido de este correo después de varios intentos.';
  return null;
}

/** A warning when the sender's domain did not pass its checks: the mail may be forged. */
export function authenticityWarning(mail: Pick<Mail, 'sentido' | 'autenticacion'>): string | null {
  if (mail.sentido !== 'ENTRANTE' || !mail.autenticacion) return null;
  const failed = (['spf', 'dkim', 'dmarc'] as const).filter((check) => mail.autenticacion?.[check] === 'fail');
  return failed.length
    ? `Cuidado: este correo no pasó los controles del remitente (${failed.join(', ').toUpperCase()}). Puede no ser de quien dice.`
    : null;
}

/**
 * R-MAIL-03 — a received HTML body is never part of the page. It goes into a sandboxed frame (no
 * scripts, forms or popups) with a policy that loads nothing from outside: remote images and
 * trackers stay blocked, only images inside the mail itself show.
 */
export function mailFrameDocument(html: string): string {
  const policy = "default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;margin:0;padding:12px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}

/** «a@x.com, b@y.com; c@z.com» → the addresses, without blanks or repeats (at most 19). */
export function addressList(value: string): string[] {
  const out = new Set<string>();
  for (const part of value.split(/[,;\s]+/)) {
    const address = part.trim().toLowerCase();
    if (address) out.add(address);
  }
  return [...out].slice(0, 19);
}

/** The editor's fonts: the ones every mail client has, so the mail looks as written. */
export const MAIL_FONTS = [
  ['Arial, Helvetica, sans-serif', 'Arial'],
  ['Verdana, Geneva, sans-serif', 'Verdana'],
  ['Tahoma, Geneva, sans-serif', 'Tahoma'],
  ["'Trebuchet MS', Helvetica, sans-serif", 'Trebuchet'],
  ['Georgia, serif', 'Georgia'],
  ["'Times New Roman', Times, serif", 'Times New Roman'],
  ["'Courier New', Courier, monospace", 'Courier New'],
] as const;

/** The editor's sizes. */
export const MAIL_SIZES = [
  ['12px', 'Chica'],
  ['14px', 'Normal'],
  ['18px', 'Grande'],
  ['24px', 'Muy grande'],
] as const;

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const ENTITIES: Record<string, string> = { nbsp: ' ', lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' };
const SKIPPED_TAGS = new Set(['style', 'script', 'head', 'title']);
const BREAK_TAGS = new Set(['br', 'p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);

/** Lines without trailing blanks and at most one empty line in a row. */
function tidyLines(text: string): string {
  const out: string[] = [];
  for (const line of text.split('\n').map((l) => l.trimEnd())) {
    if (line === '' && out.at(-1) === '') continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

/** Plain text as editor paragraphs (one per line). */
export function textParagraphs(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
}

/** Where the text goes on after </name> (what is inside <style>, <script>… is not text); -1 if never. */
function afterClosingTag(lower: string, name: string, from: number): number {
  const end = lower.indexOf(`</${name}`, from);
  const after = end < 0 ? -1 : lower.indexOf('>', end);
  return after < 0 ? -1 : after + 1;
}

/** «Para a@x.com · CC b@y.com · CCO c@z.com»: who a mail went to. */
export function recipientsText(mail: Pick<Mail, 'para' | 'cc' | 'cco'>): string {
  const parts = [`Para ${mail.para.join(', ')}`];
  if (mail.cc?.length) parts.push(`CC ${mail.cc.join(', ')}`);
  if (mail.cco?.length) parts.push(`CCO ${mail.cco.join(', ')}`);
  return parts.join(' · ');
}

/**
 * A received HTML body as plain text, to quote it. It is only read for its text (tags and
 * entities out), never put in the page: the result is escaped again before it is quoted.
 */
export function htmlAsText(html: string): string {
  const lower = html.toLowerCase();
  let out = '';
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) {
      out += html.slice(at);
      break;
    }
    out += html.slice(at, open);
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const inside = lower.slice(open + 1, close);
    const name = /^\/?([a-z\d]+)/.exec(inside)?.[1] ?? '';
    at = close + 1;
    if (!inside.startsWith('/') && SKIPPED_TAGS.has(name)) {
      at = afterClosingTag(lower, name, at);
      if (at < 0) break;
    } else if (BREAK_TAGS.has(name) && (name === 'br' || inside.startsWith('/'))) {
      out += '\n';
    }
  }
  return tidyLines(out.replace(/&(nbsp|lt|gt|quot|#39|amp);/gi, (_, entity: string) => ENTITIES[entity.toLowerCase()]));
}

/** «El 29/12/2026 14:05, ana@cliente.com escribió:» and the mail quoted below, as text. */
export function quotedMail(mail: Pick<Mail, 'de' | 'recibidoEn' | 'texto' | 'html'>, when: string): string {
  const text = (mail.texto?.trim() || (mail.html ? htmlAsText(mail.html) : '')).slice(0, 20000);
  if (!text) return '';
  return `<p>El ${escapeHtml(when)}, ${escapeHtml(mail.de)} escribió:</p><blockquote>${textParagraphs(text)}</blockquote>`;
}

/** What the editor starts with: a blank line to write on, the signature, and the quoted mail. */
export function startingBody(firma: string | null | undefined, quote = ''): string {
  const parts = ['<p></p>'];
  if (firma) parts.push('<p></p>', firma);
  if (quote) parts.push('<p></p>', quote);
  return parts.join('');
}

/** Seconds a sent mail can still be undone (the API waits this long before sending it). */
export const UNDO_SECONDS = 10;

export type SendMode = 'enviar' | 'borrador' | 'programar';

/**
 * The «when» typed in the browser («2026-12-30T09:15», its own clock) as an instant, with the
 * browser's offset from UTC in minutes (what `Date#getTimezoneOffset` gives: 180 in Argentina).
 */
export function localToIso(local: string, offsetMinutes: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match || !Number.isFinite(offsetMinutes)) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi) + offsetMinutes * 60_000;
  return Number.isNaN(utc) ? null : new Date(utc).toISOString();
}

/** How the form asks to send: now (undoable), as a draft, or at a time. */
/** A text field of a form; '' when it is missing or a file. */
export function formText(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
}

export function sendChoice(form: FormData): { modo: SendMode; enviarEn?: string } | { error: string } {
  const modo = formText(form, 'modo') || 'enviar';
  if (modo === 'borrador') return { modo };
  if (modo !== 'programar') return { modo: 'enviar' };
  const enviarEn = localToIso(formText(form, 'cuando'), Number(formText(form, 'zona') || Number.NaN));
  return enviarEn ? { modo, enviarEn } : { error: 'Elegí el día y la hora del envío.' };
}

/** Where the administrator lands after sending, keeping, or scheduling a mail. */
export function afterSend(base: string, saved: { id: string; programadoPara: string | null }, modo: SendMode): string {
  if (modo === 'borrador') return `${base}?ver=borradores&guardado=1`;
  if (modo === 'programar') return `${base}?ver=programados&programado=1`;
  const query = new URLSearchParams({ enviando: saved.id, hasta: saved.programadoPara ?? '' });
  return `${base}?${query.toString()}`;
}

/** Whole seconds left to undo a send, from the time the API gave; 0 when it is over. */
export function undoSecondsLeft(until: string | null, now: number): number {
  const end = until ? Date.parse(until) : Number.NaN;
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.min(UNDO_SECONDS, Math.ceil((end - now) / 1000)));
}

/** The small line under a mail in a folder: how many, unread, files, and where it stands. */
export function threadNote(hilo: ThreadSummary, when: (iso: string) => string): string {
  if (hilo.errorMensaje) return hilo.errorMensaje;
  if (hilo.estado === 'ENVIANDO') return 'Saliendo ahora';
  if (hilo.estado === 'PROGRAMADO' && hilo.programadoPara) return `Sale el ${when(hilo.programadoPara)}`;
  if (hilo.estado === 'BORRADOR') return 'Borrador';
  const parts = [hilo.cantidad > 1 ? `${hilo.cantidad} correos` : '1 correo'];
  if (hilo.noLeidos) parts.push(`${hilo.noLeidos} sin leer`);
  if (hilo.conAdjuntos) parts.push('con adjuntos');
  if (hilo.estado === 'RECIBIDO') parts.push('trayendo el contenido');
  if (hilo.estado === 'ERROR') parts.push('no se pudo traer el contenido');
  return parts.join(' · ');
}

/** SSD-MAIL-001 v0.7 — a template in the list, and whole (with its body). */
export type TemplateSummary = { id: string; nombre: string; asunto: string; updatedAt: string };
export type MailTemplate = TemplateSummary & { html: string };

/** A new mail from a template: its body, then the mailbox's signature. */
export function templateBody(html: string, firma: string | null | undefined): string {
  return firma ? `${html}<p></p>${firma}` : html;
}
