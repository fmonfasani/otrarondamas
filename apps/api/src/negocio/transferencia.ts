import type { Prisma } from '@prisma/client';

/**
 * D-PAY-21 (Owner, 2026-12-30; SPEC-PAY-001 §37.5) — the account a store's customers transfer to
 * when they pay an online order by bank transfer. Kept in Empresa.configuracion.transferencia; the
 * business receives the money directly and confirms it by hand (D-PAY-24).
 */
export type TransferSettings = {
  /** The store takes transfers in its online store. */
  activo: boolean;
  /** Alias CBU/CVU, as the bank gave it (BR-PAY-034). */
  alias: string | null;
  /** CBU or CVU: 22 digits, without spaces. */
  cbu: string | null;
  /** Who the account belongs to, as the customer will read it before transferring. */
  titular: string | null;
};

export const NO_TRANSFER: TransferSettings = {
  activo: false,
  alias: null,
  cbu: null,
  titular: null,
};

export const TITULAR_MAX = 80;

/** BCRA (CIMPRA 516): 6 to 20 characters, letters, digits, dot and hyphen. */
const ALIAS = /^[A-Za-z0-9.-]{6,20}$/;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** The CBU/CVU without the spaces, dots or hyphens people paste with it. */
export function cleanCbu(value: unknown): string {
  return text(value).replace(/[\s.-]/g, '');
}

/**
 * Whether `value` is a CBU or CVU with valid check digits: 22 digits in two blocks (bank and
 * branch, 8; account, 14), each closed by a check digit computed with the 9-7-1-3 weights from the
 * right, modulus 10 (BCRA, CBU rules).
 */
export function isValidCbu(value: string): boolean {
  if (!/^\d{22}$/.test(value)) return false;
  const block = (digits: string) => {
    const body = digits.slice(0, -1);
    const weights = [3, 1, 7, 9];
    let sum = 0;
    for (let i = 0; i < body.length; i++) {
      sum += Number(body[body.length - 1 - i]) * weights[i % 4];
    }
    return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
  };
  return block(value.slice(0, 8)) && block(value.slice(8));
}

export function isValidAlias(value: string): boolean {
  return ALIAS.test(value);
}

/** The store's transfer account as stored; anything malformed reads as not given. */
export function transferOf(configuracion: Prisma.JsonValue | null): TransferSettings {
  const raw = ((configuracion ?? {}) as { transferencia?: Record<string, unknown> }).transferencia;
  if (!raw || typeof raw !== 'object') return { ...NO_TRANSFER };
  const alias = text(raw.alias);
  const cbu = cleanCbu(raw.cbu);
  const titular = text(raw.titular).slice(0, TITULAR_MAX);
  const settings: TransferSettings = {
    activo: raw.activo === true,
    alias: isValidAlias(alias) ? alias : null,
    cbu: isValidCbu(cbu) ? cbu : null,
    titular: titular || null,
  };
  // A transfer needs somewhere to send it and someone to send it to.
  if (!transferReady(settings)) settings.activo = false;
  return settings;
}

/** The customer can be told where to transfer: an alias or a CBU/CVU, and the holder. */
export function transferReady(settings: TransferSettings): boolean {
  return Boolean((settings.alias || settings.cbu) && settings.titular);
}

/**
 * What the Owner typed, checked: the reasons are what the panel shows. Empty fields are allowed
 * while transfers stay off, so the Owner can save the data before turning them on.
 */
export function readTransfer(input: {
  activo?: unknown;
  alias?: unknown;
  cbu?: unknown;
  titular?: unknown;
}): { settings: TransferSettings } | { error: string } {
  const alias = text(input.alias);
  const cbu = cleanCbu(input.cbu);
  const titular = text(input.titular);
  if (alias && !isValidAlias(alias)) {
    return {
      error: 'El alias tiene de 6 a 20 caracteres: letras, números, punto y guion.',
    };
  }
  if (cbu && !isValidCbu(cbu)) {
    return {
      error: 'El CBU o CVU tiene 22 números y no coincide: revisalo en tu banco o billetera.',
    };
  }
  if (titular.length > TITULAR_MAX) {
    return { error: `El titular tiene ${TITULAR_MAX} caracteres como máximo.` };
  }
  const settings: TransferSettings = {
    activo: input.activo === true,
    alias: alias || null,
    cbu: cbu || null,
    titular: titular || null,
  };
  if (settings.activo && !transferReady(settings)) {
    return {
      error: 'Para aceptar transferencias, cargá el alias o el CBU/CVU y el titular de la cuenta.',
    };
  }
  return { settings };
}

/** What the audit keeps: whether it is on and the account's last digits, never the whole data. */
export function transferAudit(settings: TransferSettings) {
  return {
    activo: settings.activo,
    conAlias: Boolean(settings.alias),
    cbuTermina: settings.cbu ? settings.cbu.slice(-4) : null,
  };
}
