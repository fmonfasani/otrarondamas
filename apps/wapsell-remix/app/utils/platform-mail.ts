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
  estado: 'RECIBIDO' | 'LISTO' | 'ERROR';
};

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
  adjuntos: MailAttachment[];
};

export type Thread = { buzon: { id: string; direccion: string; firma?: string | null } | null; hiloId: string; mensajes: Mail[] };

export const MAIL_TABS = [
  ['entrada', 'Recibidos'],
  ['enviados', 'Enviados'],
  ['archivo', 'Archivados'],
] as const;
export type MailTab = (typeof MAIL_TABS)[number][0];

export const mailTabOf = (value: string | null): MailTab => (value === 'archivo' || value === 'enviados' ? value : 'entrada');

/** What the API takes as the inbox query: Recibidos and Enviados are the mails not archived. */
export function inboxQuery(params: URLSearchParams): string {
  const query = new URLSearchParams();
  const tab = mailTabOf(params.get('ver'));
  if (tab === 'archivo') query.set('archivados', '1');
  else query.set('carpeta', tab === 'enviados' ? 'enviados' : 'recibidos');
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  if (q) query.set('q', q);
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
