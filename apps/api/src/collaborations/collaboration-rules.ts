import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** SSD-COL-001 — the rules of a campaign and its agreements that need no database. */

export type Party = 'COMERCIO' | 'CREADOR';
export const LIVE = ['PROPUESTO', 'ACEPTADO', 'EN_CURSO'];
export const MAX_DAYS = 180;
export const PROPOSALS_PER_HOUR = 30;
/** How far ahead an extended deadline may go. */
export const EXTENSION_DAYS = 30;
/** BR-COL-011: why an accepted agreement ended early. */
export const REASONS = ['CAMBIO_DE_PLANES', 'FALTA_DE_RESPUESTA', 'DESACUERDO', 'OTRO'] as const;
export const FEES = ['FIJO', 'POR_VENTA', 'MIXTO', 'A_CONVENIR'] as const;
export const KINDS = ['POST', 'HISTORIA', 'VIDEO', 'RESENA', 'OTRO'] as const;

const DAY_MS = 86_400_000;
const fail = (code: string, message: string) => ({ code, message });
export const bad = (code: string, message: string) => new BadRequestException(fail(code, message));
export const conflict = (code: string, message: string) =>
  new ConflictException(fail(code, message));
export const badMove = () =>
  conflict('ESTADO_INVALIDO', 'Este acuerdo ya no admite esa acción. Actualizá la pantalla.');

/** A calendar day as a DATE column keeps it. */
export const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
export const toDay = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (day: string, days: number) =>
  toDay(new Date(toDate(day).getTime() + days * DAY_MS));

export type Window = { desde: string; hasta: string };
/** Days as YYYY-MM-DD compare as text. */
export const overlaps = (a: Window, b: Window) => a.desde <= b.hasta && b.desde <= a.hasta;
export const inside = (inner: Window, outer: Window) =>
  inner.desde >= outer.desde && inner.hasta <= outer.hasta;
/** The days two windows share; null if none. */
export const common = (a: Window, b: Window): Window | null =>
  overlaps(a, b)
    ? { desde: a.desde > b.desde ? a.desde : b.desde, hasta: a.hasta < b.hasta ? a.hasta : b.hasta }
    : null;

function assertDay(day: string) {
  const date = toDate(day);
  // 2027-02-31 would roll over to March.
  if (Number.isNaN(date.getTime()) || toDay(date) !== day) {
    throw bad('FECHA_INVALIDA', 'Esa fecha no existe.');
  }
}

/** D-COL-10 A. Both days count. */
export function assertWindow(w: Window) {
  assertDay(w.desde);
  assertDay(w.hasta);
  if (w.hasta < w.desde) {
    throw bad('FECHAS_INVALIDAS', 'La fecha de fin tiene que ser posterior a la de inicio.');
  }
  if (addDays(w.desde, MAX_DAYS - 1) < w.hasta) {
    throw bad('CAMPANA_MUY_LARGA', `La campaña dura como máximo ${MAX_DAYS} días.`);
  }
}

export type TermsGiven = Window & {
  honorarioTipo: (typeof FEES)[number];
  honorarioMonto?: string;
  honorarioPorcentaje?: string;
  notas?: string;
};

/** BR-COL-006: information only; each kind of fee says exactly what it needs. */
export function assertTerms(t: TermsGiven, campaign: Window, deadlines: readonly string[]) {
  assertWindow(t);
  if (!inside(t, campaign)) {
    throw bad(
      'FUERA_DE_CAMPANA',
      'Las fechas del acuerdo tienen que estar dentro de las de la campaña.',
    );
  }
  for (const deadline of deadlines) {
    assertDay(deadline);
    if (deadline < t.desde || deadline > t.hasta) {
      throw bad(
        'ENTREGABLE_FUERA_DE_FECHA',
        'La fecha límite de cada publicación tiene que estar dentro de las fechas del acuerdo.',
      );
    }
  }
  const needsAmount = t.honorarioTipo === 'FIJO' || t.honorarioTipo === 'MIXTO';
  const needsShare = t.honorarioTipo === 'POR_VENTA' || t.honorarioTipo === 'MIXTO';
  if (
    needsAmount !== (t.honorarioMonto !== undefined) ||
    needsShare !== (t.honorarioPorcentaje !== undefined)
  ) {
    throw bad(
      'HONORARIO_INVALIDO',
      'Revisá el honorario: fijo lleva monto, por venta lleva porcentaje, mixto lleva los dos y «a convenir», ninguno.',
    );
  }
  if (t.honorarioPorcentaje && new Prisma.Decimal(t.honorarioPorcentaje).gt(100)) {
    throw bad('HONORARIO_INVALIDO', 'El porcentaje va de 0 a 100.');
  }
}

/** BR-COL-008: a public https link. The server never opens it. */
export function assertEvidence(raw: string): string {
  const url = raw.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    // Told below, like any other bad link.
  }
  if (
    parsed?.protocol !== 'https:' ||
    !url.startsWith('https://') ||
    !parsed.hostname.includes('.') ||
    parsed.username ||
    parsed.password ||
    url.length < 10 ||
    url.length > 500
  ) {
    throw bad('LINK_INVALIDO', 'Pegá el link de tu publicación (https).');
  }
  return url;
}

/**
 * The days whose sales belong to an agreement (D-COL-03 A): its own, or up to the day it ended when
 * it was cut short. Two agreements of the same creator never share one (BR-COL-003), since they share
 * the code: that is what keeps each sale in a single campaign.
 */
export function measured(
  terms: Window,
  agreement: { estado: string; cerrado: string },
): Window | null {
  if (agreement.estado === 'RECHAZADO' || agreement.estado === 'RETIRADO') return null;
  const cut = agreement.estado === 'CANCELADO' || agreement.estado === 'INCUMPLIDO';
  const hasta = cut && agreement.cerrado < terms.hasta ? agreement.cerrado : terms.hasta;
  return hasta < terms.desde ? null : { desde: terms.desde, hasta };
}

/** BR-COL-004 and BR-COL-005: only the party whose turn it is, and on the terms they saw. */
export function assertTurn(
  agreement: { estado: string; version: number; turno: string },
  party: Party,
  expectedVersion: number,
) {
  if (agreement.estado !== 'PROPUESTO') throw badMove();
  if (agreement.version !== expectedVersion) {
    throw conflict('PROPUESTA_CAMBIO', 'La propuesta cambió. Revisala de nuevo.');
  }
  if (agreement.turno !== party) {
    throw conflict('NO_ES_TU_TURNO', 'Falta que responda la otra parte.');
  }
}
