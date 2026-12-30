import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * SSD-MAIL-001 v0.8 — mass mail to the platform's own lists (D-MAIL-09 A), from its own sending
 * subdomain and slowly (D-MAIL-10 A), with a one-click unsubscribe that holds for every list
 * (D-MAIL-11 A).
 */
export const MASS_SWEEP_MS = 10_000;
/** Mails per sweep: 30 a minute at most. */
export const MASS_BATCH = 5;
export const LIST_MAX_CONTACTS = 5000;
export const IMPORT_MAX_BYTES = 1024 * 1024;
const DAILY_MAX_DEFAULT = 300;

/** The sender, e.g. «Wapsell <hola@novedades.wapsell.com>»; null when not configured. */
export function massFrom(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.MASS_MAIL_FROM?.trim() || null;
}

/** How many mass mails may go out in 24 hours (a new sending domain starts low). */
export function massDailyMax(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.MASS_MAIL_DAILY_MAX);
  return Number.isInteger(value) && value > 0 ? value : DAILY_MAX_DEFAULT;
}

/** The key that signs unsubscribe links; null when not configured (or too short). */
export function unsubscribeSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.MASS_MAIL_UNSUBSCRIBE_SECRET?.trim() ?? '';
  return secret.length >= 32 ? secret : null;
}

/**
 * The customers' site (e.g. https://app.wapsell.com), where the unsubscribe page lives: it needs
 * no session nor certificate. Its own setting, not FRONTEND_URL, which points to the panel.
 */
export function publicSite(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = (env.MASS_MAIL_PUBLIC_URL ?? '').trim();
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
}

const sign = (email: string, secret: string) =>
  createHmac('sha256', secret).update(`baja:${email}`).digest('base64url');

/** The unsubscribe link of one address: whoever has it can only unsubscribe that address. */
export function unsubscribeUrl(site: string, email: string, secret: string): string {
  const e = Buffer.from(email, 'utf8').toString('base64url');
  return `${site}/baja?e=${e}&t=${sign(email, secret)}`;
}

/** The address an unsubscribe link speaks for, or null when it was not signed by us. */
export function unsubscribeEmail(e: string, t: string, secret: string): string | null {
  if (!/^[\w-]{1,700}$/.test(e) || !/^[\w-]{43}$/.test(t)) return null;
  const email = Buffer.from(e, 'base64url').toString('utf8');
  if (!EMAIL.test(email)) return null;
  const expected = Buffer.from(sign(email, secret));
  const given = Buffer.from(t);
  return expected.length === given.length && timingSafeEqual(expected, given) ? email : null;
}

const EMAIL =
  /^[^\s@<>(),;:"]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export type Contact = { email: string; nombre: string | null };

/** The cells of one line of a CSV (comma, semicolon or tab; quotes allowed). */
function cells(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else current += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';' || c === '\t') {
      out.push(current.trim());
      current = '';
    } else current += c;
  }
  out.push(current.trim());
  return out;
}

/**
 * People from a CSV or from lines typed by hand: «email» or «email, nombre» (either order; a
 * header line is skipped). Repeated addresses count once; lines without a valid one are counted.
 */
export function parseContacts(text: string): { contactos: Contact[]; invalidas: number } {
  const seen = new Map<string, Contact>();
  let invalidas = 0;
  for (const raw of text.replaceAll('\r', '').split('\n')) {
    const row = cells(raw).filter((cell) => cell !== '');
    if (row.length === 0) continue;
    const at = row.findIndex((cell) => cell.includes('@'));
    if (at < 0) {
      if (!/^(e-?mail|correo)/i.test(row.join(' '))) invalidas += 1; // not a header line
      continue;
    }
    const email = row[at].toLowerCase();
    if (!EMAIL.test(email) || email.length > 320) {
      invalidas += 1;
      continue;
    }
    const nombre = row.find((cell, i) => i !== at)?.slice(0, 120) ?? null;
    if (!seen.has(email)) seen.set(email, { email, nombre });
  }
  return { contactos: [...seen.values()], invalidas };
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replaceAll(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
const NAME_FIELD = /\{\{\s*nombre\s*\}\}/gi;

/** The text without the spaces and tabs at its end (by hand: a regex here backtracks). */
function trimSpacesEnd(text: string): string {
  let end = text.length;
  while (end > 0 && (text[end - 1] === ' ' || text[end - 1] === '\t')) end -= 1;
  return text.slice(0, end);
}

/**
 * «{{nombre}}» becomes the person's name (escaped in the HTML). Without a name it goes away with
 * the space before it, so «Hola {{nombre}}:» reads «Hola:», not «Hola :».
 */
export function personalize(text: string, nombre: string | null, html: boolean): string {
  const value = nombre?.trim() ?? '';
  if (!value) {
    const parts = text.split(NAME_FIELD);
    return parts.map((part, i) => (i < parts.length - 1 ? trimSpacesEnd(part) : part)).join('');
  }
  return text.replaceAll(NAME_FIELD, html ? escapeHtml(value) : value);
}

/** The line every mass mail ends with: why it arrives, and the way out. */
export function unsubscribeFooter(url: string): { html: string; text: string } {
  return {
    html: `<hr><p style="font-size:12px;color:#666666">Recibís este correo porque te anotaste para recibir novedades de Wapsell. <a href="${escapeHtml(url)}">Darme de baja</a></p>`,
    text: `\n\n--\nRecibís este correo porque te anotaste para recibir novedades de Wapsell.\nPara darte de baja: ${url}`,
  };
}

/** RFC 8058 one-click unsubscribe, which Gmail and Yahoo ask of bulk senders. */
export function unsubscribeHeaders(url: string): Record<string, string> {
  return { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}

/** SSD-MAIL-001 v0.9 — a list's welcome and series (D-MAIL-13 A) and repeating campaigns (D-MAIL-14 A). */
export const STEPS_MAX = 10;
export const STEP_DAYS_MAX = 365;
/** A repeating campaign's next draft appears this long before its date, to review it in time. */
export const REPEAT_DRAFT_AHEAD_MS = 2 * 24 * 60 * 60_000;
export const DAY_MS = 24 * 60 * 60_000;

export type Repeat = 'NUNCA' | 'SEMANAL' | 'MENSUAL';

/**
 * The date of the next one: a week later, or the same day of the next month (the 31st becomes the
 * month's last day). Null when it does not repeat.
 */
export function nextDate(from: Date, repetir: Repeat): Date | null {
  if (repetir === 'SEMANAL') return new Date(from.getTime() + 7 * DAY_MS);
  if (repetir !== 'MENSUAL') return null;
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

/**
 * Who a step is for (D-MAIL-13 A): people who joined after the series was turned on and after the
 * step was added, at least `dias` days ago. The window's limits, as join dates.
 */
export function stepWindow(
  step: { dias: number; createdAt: Date },
  activadaEn: Date,
  now: Date,
): { desde: Date; hasta: Date } | null {
  const desde = new Date(Math.max(activadaEn.getTime(), step.createdAt.getTime()));
  const hasta = new Date(now.getTime() - step.dias * DAY_MS);
  return hasta.getTime() >= desde.getTime() ? { desde, hasta } : null;
}

/** SSD-MAIL-001 v0.11 (D-MAIL-19) — an open or a click as Resend reports it, or null. */
export type TrackingEvent = { tipo: 'APERTURA' | 'CLIC'; emailId: string; at: Date };

const TRACKED: Record<string, TrackingEvent['tipo']> = {
  'email.opened': 'APERTURA',
  'email.clicked': 'CLIC',
};

/** Reads only the type, the email id and the time; the rest (IP, browser, link) is not kept. */
export function readTrackingEvent(payload: unknown, now = new Date()): TrackingEvent | null {
  if (!payload || typeof payload !== 'object') return null;
  const { type, created_at, data } = payload as {
    type?: unknown;
    created_at?: unknown;
    data?: { email_id?: unknown };
  };
  const tipo = typeof type === 'string' ? TRACKED[type] : undefined;
  const emailId = typeof data?.email_id === 'string' ? data.email_id.trim() : '';
  if (!tipo || !emailId) return null;
  const at = typeof created_at === 'string' ? new Date(created_at) : now;
  return { tipo, emailId, at: Number.isNaN(at.getTime()) ? now : at };
}
