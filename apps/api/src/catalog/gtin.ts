/**
 * F1 (Owner 2026-12-11, D5): a barcode is a GS1 GTIN — EAN-8, UPC-A (12), EAN-13 or GTIN-14 —
 * whose last digit is the check digit: weights 3 and 1 alternate from the right (excluding the
 * check digit), and the check digit takes the sum to the next multiple of 10.
 * Argentine products usually start with 779 (GS1 Argentina).
 */
const GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/** The check digit the first n-1 digits call for. */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/** Digits only, without the spaces or dashes people type; null when it is not a valid GTIN. */
export function normalizeGtin(value: string): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits) || !GTIN_LENGTHS.has(digits.length)) return null;
  const body = digits.slice(0, -1);
  return gtinCheckDigit(body) === Number(digits.at(-1)) ? digits : null;
}

/** Why a barcode is rejected, in words for the person typing it; null when it is valid. */
export function gtinProblem(value: string): string | null {
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits)) return 'El código de barras lleva solo números.';
  if (!GTIN_LENGTHS.has(digits.length)) {
    return 'El código de barras tiene 8, 12, 13 o 14 números (EAN-8, UPC, EAN-13 o GTIN-14).';
  }
  if (normalizeGtin(digits) === null) {
    return 'El código de barras no es válido: revisá los números (el último no coincide).';
  }
  return null;
}
