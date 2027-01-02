import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, type EstadoTransferenciaStock } from '@prisma/client';
import type { Permission } from '../authorization/canonical-permissions';

/** SSD-SUC-001 §21.2 — the rules of a transfer between branches. Pure, for its tests. */

export type TransferStep =
  'aprobar' | 'rechazar' | 'preparar' | 'despachar' | 'recibir' | 'resolver' | 'cancelar';

interface StepRule {
  from: readonly EstadoTransferenciaStock[];
  permission: Permission;
  /** The end the person must work in. */
  end: 'origen' | 'destino' | 'ambos' | 'cualquiera';
}

/** What each step needs: where the transfer must be, and who takes it. */
export const STEPS: Readonly<Record<TransferStep, StepRule>> = {
  aprobar: { from: ['SOLICITADA'], permission: 'STOCK_TRANSFER_APPROVE', end: 'origen' },
  rechazar: { from: ['SOLICITADA'], permission: 'STOCK_TRANSFER_APPROVE', end: 'origen' },
  preparar: { from: ['APROBADA'], permission: 'STOCK_TRANSFER_DISPATCH', end: 'origen' },
  despachar: {
    from: ['APROBADA', 'PREPARANDO'],
    permission: 'STOCK_TRANSFER_DISPATCH',
    end: 'origen',
  },
  recibir: {
    from: ['EN_TRANSITO', 'RECIBIDA_PARCIAL'],
    permission: 'STOCK_TRANSFER_RECEIVE',
    end: 'destino',
  },
  resolver: { from: ['CON_DIFERENCIA'], permission: 'STOCK_TRANSFER_APPROVE', end: 'ambos' },
  cancelar: {
    from: ['SOLICITADA', 'APROBADA', 'PREPARANDO'],
    permission: 'STOCK_TRANSFER_REQUEST',
    end: 'cualquiera',
  },
};

export const STATE_LABEL: Record<EstadoTransferenciaStock, string> = {
  SOLICITADA: 'pedida',
  APROBADA: 'aprobada',
  PREPARANDO: 'en preparación',
  EN_TRANSITO: 'en camino',
  RECIBIDA_PARCIAL: 'recibida en parte',
  CON_DIFERENCIA: 'con diferencia',
  RECIBIDA: 'recibida',
  CERRADA: 'cerrada',
  RECHAZADA: 'rechazada',
  CANCELADA: 'cancelada',
};

export interface TransferPeople {
  solicitadaPorId: string;
  despachadaPorId: string | null;
  /** Everyone who received a part of it. */
  receivers: readonly string[];
}

/**
 * D-SUC-09 A: different people at each end. Nobody approves what they asked for (BR-SUC-043), receives
 * what they sent (BR-SUC-039) or solves a difference of a transfer they sent or received (BR-SUC-038).
 * The Owner may do all of it: they may be alone. Null when the person may take the step.
 */
export function samePersonProblem(
  step: TransferStep,
  people: TransferPeople,
  actor: { usuarioId: string; isOwner: boolean },
): string | null {
  if (actor.isOwner) return null;
  const { usuarioId } = actor;
  if (step === 'aprobar' && people.solicitadaPorId === usuarioId) {
    return 'La pediste vos: la tiene que aprobar otra persona.';
  }
  if (step === 'recibir' && people.despachadaPorId === usuarioId) {
    return 'La despachaste vos: la tiene que recibir otra persona.';
  }
  const moved = people.despachadaPorId === usuarioId || people.receivers.includes(usuarioId);
  if (step === 'resolver' && moved) {
    return 'La despachaste o la recibiste vos: la diferencia la resuelve otra persona.';
  }
  return null;
}

/** One lot of a transfer: what left, and where it ended so far. */
export interface SentLot {
  id: string;
  cantidad: Prisma.Decimal;
  cantidadRecibida: Prisma.Decimal;
  cantidadDaniada: Prisma.Decimal;
  cantidadFaltante: Prisma.Decimal;
}

const dec = (value: number | undefined) => new Prisma.Decimal(value ?? 0);
const pendingOf = (lot: SentLot) =>
  lot.cantidad.minus(lot.cantidadRecibida).minus(lot.cantidadDaniada).minus(lot.cantidadFaltante);

function byId<T extends { loteId: string }>(entries: readonly T[], lots: readonly SentLot[]) {
  const map = new Map(entries.map((entry) => [entry.loteId, entry]));
  if (map.size !== entries.length) throw new BadRequestException('Hay un lote repetido.');
  if ([...map.keys()].some((id) => !lots.some((lot) => lot.id === id))) {
    throw new BadRequestException('Uno de los lotes no es de esta transferencia.');
  }
  return map;
}

export interface Reception {
  lotId: string;
  recibido: Prisma.Decimal;
  daniado: Prisma.Decimal;
  faltante: Prisma.Decimal;
}

/**
 * BR-SUC-034: what this reception adds to each lot, and the state it leaves. Never more than what is
 * on the way; what nobody named is still on the way.
 */
export function settleReception(
  lots: readonly SentLot[],
  entries: ReadonlyArray<{
    loteId: string;
    recibido: number;
    daniado?: number;
    faltante?: number;
  }>,
): { changes: Reception[]; estado: EstadoTransferenciaStock; hasDifference: boolean } {
  const named = byId(entries, lots);
  const changes: Reception[] = [];
  let onTheWay = false;
  let difference = false;
  for (const lot of lots) {
    const entry = named.get(lot.id);
    const change = {
      lotId: lot.id,
      recibido: dec(entry?.recibido),
      daniado: dec(entry?.daniado),
      faltante: dec(entry?.faltante),
    };
    const total = change.recibido.plus(change.daniado).plus(change.faltante);
    const pending = pendingOf(lot);
    if (total.gt(pending)) {
      throw new BadRequestException(
        `Faltaba llegar ${pending.toString()}; no podés anotar ${total.toString()}.`,
      );
    }
    if (total.gt(0)) changes.push(change);
    if (total.lt(pending)) onTheWay = true;
    if (
      lot.cantidadDaniada
        .plus(lot.cantidadFaltante)
        .plus(change.daniado)
        .plus(change.faltante)
        .gt(0)
    ) {
      difference = true;
    }
  }
  if (changes.length === 0) throw new BadRequestException('Anotá cuánto llegó.');
  return {
    changes,
    estado: onTheWay ? 'RECIBIDA_PARCIAL' : difference ? 'CON_DIFERENCIA' : 'RECIBIDA',
    hasDifference: changes.some((c) => c.daniado.plus(c.faltante).gt(0)),
  };
}

export interface Solution {
  lotId: string;
  perdido: Prisma.Decimal;
  aparecido: Prisma.Decimal;
  devuelto: Prisma.Decimal;
}

/** BR-SUC-038: every damaged or missing unit ends somewhere, and only missing ones may appear. */
export function settleDifference(
  lots: readonly SentLot[],
  entries: ReadonlyArray<{
    loteId: string;
    perdido?: number;
    aparecido?: number;
    devuelto?: number;
  }>,
): Solution[] {
  const named = byId(entries, lots);
  return lots.flatMap((lot) => {
    const entry = named.get(lot.id);
    const solution = {
      lotId: lot.id,
      perdido: dec(entry?.perdido),
      aparecido: dec(entry?.aparecido),
      devuelto: dec(entry?.devuelto),
    };
    const difference = lot.cantidadDaniada.plus(lot.cantidadFaltante);
    const total = solution.perdido.plus(solution.aparecido).plus(solution.devuelto);
    if (!total.equals(difference)) {
      throw new BadRequestException(
        `La diferencia es de ${difference.toString()} y resolviste ${total.toString()}.`,
      );
    }
    if (solution.aparecido.gt(lot.cantidadFaltante)) {
      throw new BadRequestException(
        'Lo que llegó dañado no entra como aparecido: es pérdida o vuelve al origen.',
      );
    }
    return total.gt(0) ? [solution] : [];
  });
}

/** The transfer is where the step needs it, and nobody moved it since the person read it. */
export function assertStep(
  step: TransferStep,
  transfer: { estado: EstadoTransferenciaStock; version: number },
  version: number,
): void {
  if (transfer.version !== version) {
    throw new ConflictException('La transferencia cambió mientras la mirabas. Actualizá.');
  }
  if (!STEPS[step].from.includes(transfer.estado)) {
    throw new ConflictException(`Esta transferencia ya está ${STATE_LABEL[transfer.estado]}.`);
  }
}
