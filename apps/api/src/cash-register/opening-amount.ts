import { BadRequestException } from '@nestjs/common';

/**
 * BR-CASH-043 / D-CASH-25 (Owner, 2026-12-17): the opening amount starts from the final amount of
 * the last closing. Whoever opens may change it, but then says why (3 to 200 characters). It never
 * blocks the opening.
 *
 * Returns the reason to store on the opening: only when the amount differs from the last closing.
 * Without a previous closing, or with the same amount, nothing is stored.
 */
export function openingReason(
  lastClosingAmount: number | null,
  montoInicial: number,
  motivo: string | undefined,
): string | null {
  if (lastClosingAmount === null) return null;
  if (Math.round(lastClosingAmount * 100) === Math.round(montoInicial * 100)) return null;
  const reason = motivo?.trim() ?? '';
  if (reason.length < 3) {
    throw new BadRequestException(
      'El monto inicial no coincide con el último cierre: el motivo es obligatorio (al menos 3 caracteres).',
    );
  }
  return reason;
}
