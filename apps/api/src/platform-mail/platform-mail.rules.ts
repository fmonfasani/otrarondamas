import { createHmac, timingSafeEqual } from 'node:crypto';
import * as path from 'node:path';

/**
 * SSD-MAIL-001 — pure rules of the platform's own mail: no database, no network, so they are
 * tested on their own.
 */

/** How far a notice's timestamp may be from our clock (seconds). */
export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

/** Largest attachment stored on disk; a bigger one keeps only its metadata. */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;

/** Attempts to fetch a mail's body before it is marked ERROR. */
export const FETCH_MAX_ATTEMPTS = 6;

/** Wait before the next attempt, by attempts already made (1 → 1 minute … 5 → 12 hours). */
const BACKOFF_MINUTES = [1, 5, 30, 120, 720];

export type SignatureCheck = 'OK' | 'NO_SECRET' | 'MISSING_HEADERS' | 'STALE' | 'MISMATCH';

/**
 * BR-MAIL-002 — Resend signs its webhooks with Svix: HMAC-SHA256 over
 * `${svix-id}.${svix-timestamp}.${raw body}`, keyed with the base64 part of the `whsec_` secret,
 * sent as space-separated `v1,<base64>` entries. The raw body must be used as received.
 */
export function verifySvixSignature(input: {
  secret: string | undefined;
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
  rawBody: Buffer | string | undefined;
  now?: Date;
}): SignatureCheck {
  const secret = input.secret?.trim();
  if (!secret) return 'NO_SECRET';
  const { id, timestamp, signature } = input;
  if (!id || !timestamp || !signature || input.rawBody === undefined) return 'MISSING_HEADERS';

  const seconds = Number(timestamp);
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (!Number.isInteger(seconds) || Math.abs(nowSeconds - seconds) > WEBHOOK_TOLERANCE_SECONDS) {
    return 'STALE';
  }

  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const body = typeof input.rawBody === 'string' ? input.rawBody : input.rawBody.toString('utf8');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();

  for (const entry of signature.split(' ')) {
    const [version, value] = entry.split(',', 2);
    if (version !== 'v1' || !value) continue;
    const given = Buffer.from(value, 'base64');
    if (given.length === expected.length && timingSafeEqual(given, expected)) return 'OK';
  }
  return 'MISMATCH';
}

/** The bare address, lower case: `"Ana" <Ana@Ej.com>` → `ana@ej.com`; null when there is none. */
export function bareAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const inside = /<([^<>]+)>/.exec(value);
  const address = (inside ? inside[1] : value).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? address : null;
}

/** Every bare address of a list that may come as an array or a single string. */
export function bareAddresses(value: unknown): string[] {
  const out = new Set<string>();
  if (value === undefined || value === null) return [];
  const items: unknown[] = Array.isArray(value) ? value : [value];
  for (const item of items) {
    const address = bareAddress(item);
    if (address) out.add(address);
  }
  return [...out];
}

/** The Message-IDs of a References or In-Reply-To header, in order, without angle brackets. */
export function messageIds(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const found = value.match(/<[^<>\s]+>/g);
  if (found) return found.map((v) => v.slice(1, -1));
  const bare = value.trim();
  return bare ? [bare.replace(/^<|>$/g, '')] : [];
}

/** A header of Resend's `headers` object, whatever its case; arrays give their first value. */
export function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() !== wanted) continue;
    if (typeof value === 'string') return value;
    if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  }
  return undefined;
}

/**
 * The thread of a mail: the one of the first known mail it answers (In-Reply-To first, then
 * References from newest to oldest); a mail that answers nothing known starts its own.
 */
export function resolveThread(
  own: { id: string; inReplyTo: string[]; references: string[] },
  threadOf: (messageId: string) => string | undefined,
): string {
  const candidates = [...own.inReplyTo, ...[...own.references].reverse()];
  for (const candidate of candidates) {
    const thread = threadOf(candidate);
    if (thread) return thread;
  }
  return own.id;
}

/** When to try again after `attempts` failed fetches; null once they are used up. */
export function nextAttempt(attempts: number, now: Date): Date | null {
  if (attempts >= FETCH_MAX_ATTEMPTS) return null;
  const minutes = BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length) - 1] ?? 1;
  return new Date(now.getTime() + minutes * 60_000);
}

/**
 * The receiving domains the Owner configured: PLATFORM_MAIL_DOMAIN, one or several separated by
 * commas (Owner 2026-12-29: business.wapsell.com and wapsell.com). Lower case, without repeats;
 * anything that is not a domain name is left out. The first one is the default.
 */
export function mailDomains(env: NodeJS.ProcessEnv = process.env): string[] {
  const out = new Set<string>();
  for (const part of (env.PLATFORM_MAIL_DOMAIN ?? '').split(',')) {
    const domain = part.trim().toLowerCase();
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) out.add(domain);
  }
  return [...out];
}

/** Folder of the platform mail's attachments (D-MAIL-05 A); null: they are not stored. */
export function mailStorageDir(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.PLATFORM_MAIL_STORAGE_DIR) return env.PLATFORM_MAIL_STORAGE_DIR;
  if (env.MESSAGING_STORAGE_DIR) return path.join(env.MESSAGING_STORAGE_DIR, 'correo-plataforma');
  return null;
}

/** The file of a stored key, refusing any key that would step outside the folder. */
export function mailFilePath(dir: string, storageKey: string): string | null {
  const root = path.resolve(dir);
  const full = path.resolve(root, storageKey);
  return full.startsWith(root + path.sep) ? full : null;
}

/** A download link Resend gave us: https only, so a notice can never point us inside. */
export function isSafeDownloadUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Most recipients one mail may have (To and Cc together). */
export const MAX_RECIPIENTS = 20;

/** «Re: » once, whatever the case of the one already there. */
export function replySubject(subject: string): string {
  const clean = subject.trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`.trim();
}

/** The References of a reply: the ones of the mail it answers, then that mail's own id. */
export function replyReferences(references: string | null, messageId: string | null): string {
  const ids = [...messageIds(references ?? ''), ...(messageId ? [messageId] : [])];
  return [...new Set(ids)].map((id) => `<${id}>`).join(' ');
}

/** What the administrator typed, as safe HTML: escaped, with its line breaks. */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  return `<div style="white-space:pre-wrap">${escaped.replace(/\r?\n/g, '<br>')}</div>`;
}

/** SSD-MAIL-001 v0.10 (D-MAIL-16 A) — how long a thread stays in Papelera before it is deleted. */
export const TRASH_DAYS = 30;
/** D-MAIL-17 A — the colors a label can have; the web paints each one. */
export const LABEL_COLORS = [
  'gris',
  'rojo',
  'naranja',
  'amarillo',
  'verde',
  'azul',
  'violeta',
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];
export const LABELS_MAX = 30;
export const FILTERS_MAX = 50;

export type FilterField = 'DE' | 'PARA' | 'ASUNTO';
export type MailFilter = {
  campo: FilterField;
  contiene: string;
  etiquetaId: string | null;
  archivar: boolean;
  marcarLeido: boolean;
  papelera: boolean;
};

/**
 * D-MAIL-18 — whether a filter takes an arriving mail: the field contains the text, without
 * caring about upper case. PARA looks at To and Cc.
 */
export function filterMatches(
  filter: Pick<MailFilter, 'campo' | 'contiene'>,
  mail: { de: string; para: string[]; cc: string[]; asunto: string },
): boolean {
  const needle = filter.contiene.trim().toLowerCase();
  if (!needle) return false;
  return filterField(filter.campo, mail).some((text) => text.toLowerCase().includes(needle));
}

function filterField(
  campo: FilterField,
  mail: { de: string; para: string[]; cc: string[]; asunto: string },
): string[] {
  if (campo === 'DE') return [mail.de];
  if (campo === 'PARA') return [...mail.para, ...mail.cc];
  return [mail.asunto];
}

/** What all the filters that take a mail do together. */
export function filterActions(filters: MailFilter[]) {
  return {
    etiquetas: [...new Set(filters.flatMap((f) => (f.etiquetaId ? [f.etiquetaId] : [])))],
    archivar: filters.some((f) => f.archivar),
    marcarLeido: filters.some((f) => f.marcarLeido),
    papelera: filters.some((f) => f.papelera),
  };
}
