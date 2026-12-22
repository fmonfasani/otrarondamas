import { randomInt } from 'crypto';
import type { TipoIdentificador } from '@prisma/client';
import { gtinProblem, normalizeGtin } from './gtin';

/**
 * SSD-INV-QR-001 §4 — pure helpers for product identifiers. No I/O.
 *
 * A Wapsell QR carries an opaque token: no database id, price, stock or business data (§4.2).
 * The label shows it as `WPS-<token>`; the QR encodes a URL of the business's store, so a phone's
 * camera opens the product page and the panel's scanner reads the same token.
 */

/** Without 0/O, 1/I/L and U, so a token can be typed from a label without doubt. */
export const TOKEN_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const TOKEN_LENGTH = 8;
/** What the label prints before the token. */
export const QR_LABEL_PREFIX = 'WPS-';

const TOKEN_RE = new RegExp(`^[${TOKEN_ALPHABET}]{${TOKEN_LENGTH}}$`);
/** Control characters scanners send around a code (prefix/suffix, GS separators). */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** A new random token (30^8 ≈ 6.6·10^11 values); the database refuses a repeated one. */
export function newQrToken(pick: (max: number) => number = randomInt): string {
  let token = '';
  for (let i = 0; i < TOKEN_LENGTH; i++) token += TOKEN_ALPHABET[pick(TOKEN_ALPHABET.length)];
  return token;
}

export function isQrToken(value: string): boolean {
  return TOKEN_RE.test(value);
}

/** The code printed under the QR. */
export function qrLabelCode(token: string): string {
  return `${QR_LABEL_PREFIX}${token}`;
}

/** What the QR encodes: the store's page for the token, which resolves it (§4.2). */
export function qrUrl(webBase: string, businessSlug: string, token: string): string {
  return `${webBase.replace(/\/+$/, '')}/tienda/${encodeURIComponent(businessSlug)}/p/${token}`;
}

export type GtinType = Extract<TipoIdentificador, 'EAN13' | 'EAN8' | 'UPC' | 'GTIN14'>;
export const GTIN_TYPES: readonly GtinType[] = ['EAN13', 'EAN8', 'UPC', 'GTIN14'];

const TYPE_BY_LENGTH: Record<number, GtinType> = {
  8: 'EAN8',
  12: 'UPC',
  13: 'EAN13',
  14: 'GTIN14',
};
const LENGTH_BY_TYPE: Record<GtinType, number> = { EAN8: 8, UPC: 12, EAN13: 13, GTIN14: 14 };

export function isGtinType(tipo: TipoIdentificador): tipo is GtinType {
  return (GTIN_TYPES as readonly string[]).includes(tipo);
}

/**
 * The same GTIN written with 8, 12, 13 or 14 digits (leading zeros), so a UPC and the EAN-13
 * that pads it with a zero are recognised as one code.
 */
export function gtinVariants(digits: string): string[] {
  const full = digits.padStart(14, '0');
  const forms = new Set([digits, full]);
  for (const length of [8, 12, 13]) {
    if (/^0*$/.test(full.slice(0, 14 - length))) forms.add(full.slice(14 - length));
  }
  return [...forms];
}

/** What a read code is, after removing what scanners and people add around it. */
export type ReadCode =
  | { kind: 'qr'; token: string }
  | { kind: 'gtin'; digits: string; tipo: GtinType }
  | { kind: 'text'; value: string };

/**
 * Classifies a code read by a camera, a 2D scanner (keyboard emulation) or typed by a person
 * (§10.4 steps 1-2). A 13-digit number is a GTIN only when its check digit is right; otherwise
 * it is read as text (an internal or supplier code).
 */
export function classifyCode(raw: string): ReadCode | null {
  const value = raw.replace(CONTROL_CHARS, '').trim();
  if (!value || value.length > 512) return null;

  const url = /^https?:\/\/[^\s]+$/i.test(value) ? safeUrl(value) : null;
  if (url) {
    const match = /\/p\/([^/?#]+)\/?$/.exec(url.pathname);
    const token = match ? decodeURIComponent(match[1]).toUpperCase() : '';
    if (isQrToken(token)) return { kind: 'qr', token };
    return { kind: 'text', value: value.toUpperCase() };
  }

  const upper = value.toUpperCase();
  const prefixed = /^WPS-?([A-Z0-9]+)$/.exec(upper);
  if (prefixed && isQrToken(prefixed[1])) return { kind: 'qr', token: prefixed[1] };

  const digits = value.replace(/[\s-]/g, '');
  if (/^\d+$/.test(digits)) {
    const gtin = normalizeGtin(digits);
    if (gtin) return { kind: 'gtin', digits: gtin, tipo: TYPE_BY_LENGTH[gtin.length] };
  }
  if (isQrToken(upper)) return { kind: 'qr', token: upper };
  return { kind: 'text', value: upper };
}

/** A read that is written as a Wapsell QR (its URL or the printed `WPS-…`), not a bare code. */
export function looksLikeWapsellQr(raw: string): boolean {
  return /^(WPS-?|https?:\/\/)/i.test(raw.replace(CONTROL_CHARS, '').trim());
}

/**
 * SSD-INV-QR-001 D-INVQR-09: the type and value of an external code read by a scanner, so the
 * person who attaches it from the count does not have to name it. A GTIN with a right check digit
 * is its own type (EAN-13, EAN-8, UPC, GTIN-14); anything else is the business's own code. A
 * Wapsell QR is generated, never attached; a bare token-shaped text is an own code.
 */
export function externalCodeOf(
  raw: string,
): { ok: true; tipo: GtinType | 'OTRO'; valor: string } | { ok: false; problema: string } {
  const read = classifyCode(raw);
  if (!read) return { ok: false, problema: 'Escribí el código.' };
  if (read.kind === 'gtin') return { ok: true, tipo: read.tipo, valor: read.digits };
  if (read.kind === 'qr') {
    if (looksLikeWapsellQr(raw)) {
      return {
        ok: false,
        problema: 'Ese es un QR de Wapsell: se genera desde el producto, no se asocia.',
      };
    }
    return { ok: true, tipo: 'OTRO', valor: read.token };
  }
  return { ok: true, tipo: 'OTRO', valor: read.value };
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Longest supplier or other code accepted. */
export const MAX_TEXT_CODE = 64;

/**
 * The stored form of an external identifier, or why it is refused (in words for the person
 * typing it). GTINs keep their digits and must match the type chosen; the rest go upper case.
 */
export function normalizeExternal(
  tipo: TipoIdentificador,
  raw: string,
): { ok: true; valor: string } | { ok: false; problema: string } {
  if (tipo === 'QR_WAPSELL') {
    return { ok: false, problema: 'El QR de Wapsell se genera, no se carga a mano.' };
  }
  if (isGtinType(tipo)) {
    const problem = gtinProblem(raw);
    if (problem) return { ok: false, problema: problem };
    const digits = raw.replace(/[\s-]/g, '');
    if (digits.length !== LENGTH_BY_TYPE[tipo]) {
      return {
        ok: false,
        problema: `Un código ${LABEL[tipo]} tiene ${LENGTH_BY_TYPE[tipo]} números; este tiene ${digits.length}.`,
      };
    }
    return { ok: true, valor: digits };
  }
  const text = raw.replace(CONTROL_CHARS, '').trim().toUpperCase();
  if (!text) return { ok: false, problema: 'Escribí el código.' };
  if (text.length > MAX_TEXT_CODE) {
    return { ok: false, problema: `El código tiene hasta ${MAX_TEXT_CODE} caracteres.` };
  }
  return { ok: true, valor: text };
}

/** How each type is named to people. */
export const LABEL: Record<TipoIdentificador, string> = {
  QR_WAPSELL: 'QR Wapsell',
  EAN13: 'EAN-13',
  EAN8: 'EAN-8',
  UPC: 'UPC',
  GTIN14: 'GTIN-14',
  PROVEEDOR: 'de proveedor',
  OTRO: 'propio',
};

/** The identifier type of a GTIN by its length (for barcodes stored on the product). */
export function gtinTypeOf(digits: string): GtinType | null {
  return TYPE_BY_LENGTH[digits.length] ?? null;
}
