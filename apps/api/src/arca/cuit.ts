/**
 * OR-B4-058 — a CUIT is 11 digits: a 2-digit type, the 8-digit DNI (or company number) and a
 * check digit computed from the other ten. The check digit is verified here, before asking ARCA.
 */
const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** The 11 digits, or null when it is not a CUIT (dashes, dots and spaces are allowed). */
export function normalizeCuit(input: string): string | null {
  const digits = input.replace(/[\s.-]/g, '');
  return /^\d{11}$/.test(digits) ? digits : null;
}

export function isValidCuit(cuit: string): boolean {
  if (!/^\d{11}$/.test(cuit)) return false;
  const sum = WEIGHTS.reduce((total, weight, i) => total + weight * Number(cuit[i]), 0);
  const rest = 11 - (sum % 11);
  const check = rest === 11 ? 0 : rest === 10 ? 9 : rest;
  return check === Number(cuit[10]);
}

/** 20-12345678-3 as it is usually written. */
export function formatCuit(cuit: string): string {
  return `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
}

/** The DNI inside a person's CUIT (digits 3 to 10), without leading zeros. */
export function dniInCuit(cuit: string): string {
  return String(Number(cuit.slice(2, 10)));
}

/**
 * OR-B4-058 rule 3 — the CUIT belongs to whoever owns the Mercado Pago account: the account's
 * CUIT is the same, or the account is a person's identified by DNI and that DNI is inside the
 * CUIT (a monotributista's usual case).
 */
export function cuitMatchesIdentification(
  cuit: string,
  identification: { type?: string | null; number?: string | null } | null,
): boolean {
  const type = (identification?.type ?? '').toUpperCase();
  const number = (identification?.number ?? '').replace(/\D/g, '');
  if (!number) return false;
  if (type === 'CUIT' || type === 'CUIL') return number === cuit;
  if (type === 'DNI') return String(Number(number)) === dniInCuit(cuit);
  return false;
}
