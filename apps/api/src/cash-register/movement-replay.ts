import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { CashTx } from './cash-lock';

/** What a manual movement request says, as RegisterMovementDto carries it. */
export type MovementRequest = {
  tipo: string;
  monto: number;
  descripcion?: string;
  idempotencyKey?: string;
};

/** The parts of a stored movement that a retry has to repeat. */
export type StoredMovement = { tipo: string; monto: unknown; descripcion: string | null };

/**
 * BR-CASH-031: a retry is the same request again. Type, amount (to the cent) and description
 * (trimmed, as registerMovement stores it) must match the movement recorded with that key.
 */
export function sameMovement(stored: StoredMovement, request: MovementRequest): boolean {
  const cents = (value: unknown) => Math.round(Number(value) * 100);
  const description = request.descripcion?.trim() || null;
  return (
    stored.tipo === request.tipo &&
    cents(stored.monto) === cents(request.monto) &&
    (stored.descripcion ?? null) === description
  );
}

/**
 * BR-CASH-031 / EXC-CASH-13: the movement already recorded in this business with the request's
 * key, or null. The same key with other content is refused (409): it is not a retry, and
 * recording it would hide the first movement.
 */
export async function movementReplay(
  client: CashTx,
  companyId: string,
  request: MovementRequest & { idempotencyKey: string },
) {
  const tx = client as Prisma.TransactionClient;
  const stored = await tx.movimientoCaja.findFirst({
    where: { businessId: companyId, idempotencyKey: request.idempotencyKey },
  });
  if (!stored) return null;
  if (!sameMovement(stored, request)) {
    throw new ConflictException(
      'Ese movimiento ya se registró con otros datos. Recargá la página y cargalo de nuevo.',
    );
  }
  return stored;
}
