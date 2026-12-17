/**
 * D-PAY-15 (Owner, 2026-12-17): the methods a sale can be paid with at the counter. Debit and
 * credit card are two methods, so the closing and the reports show them apart. A card is charged
 * on the business's own terminal: Wapsell only records it (D-PAY-16).
 */
export const CARD_METHODS = ['tarjeta_debito', 'tarjeta_credito'] as const;

export const COUNTER_METHODS = ['efectivo', 'transferencia', 'QR', ...CARD_METHODS] as const;

export type CounterMethod = (typeof COUNTER_METHODS)[number];

export function isCardMethod(method: string | null | undefined): boolean {
  return (CARD_METHODS as readonly string[]).includes(method ?? '');
}

/** BR-PAY-029: a card payment carries the terminal's receipt number (cupón), at least 3 chars. */
export function hasCardCoupon(reference: string | null | undefined): boolean {
  return (reference ?? '').trim().length >= 3;
}

const LABELS: Record<string, string> = {
  tarjeta_debito: 'tarjeta de débito',
  tarjeta_credito: 'tarjeta de crédito',
};

/** How a method reads in a sentence ("por tarjeta de débito"); other methods read as stored. */
export function methodLabel(method: string): string {
  return LABELS[method] ?? method;
}
