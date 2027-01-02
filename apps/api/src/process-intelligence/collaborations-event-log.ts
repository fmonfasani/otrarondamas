/**
 * SSD-COL-001 §28: the event log of Collaborations, rebuilt read-only from the audit trail every
 * transition already writes. One case per agreement; what happens to its deliverables is part of it.
 *
 * No names and no free text: who acted is the party, never the person.
 *
 * Limit: the views of §25 (D-COL-12 B) are not here. Nothing stores them until the outbox exists.
 */
export const COLLABORATION_ACTIVITIES = {
  PROPOSED: 'AgreementProposed',
  COUNTERED: 'AgreementCounterProposed',
  ACCEPTED: 'AgreementAccepted',
  REJECTED: 'AgreementRejected',
  WITHDRAWN: 'AgreementWithdrawn',
  STARTED: 'AgreementStarted',
  OVERDUE: 'DeliverableOverdue',
  EXTENDED: 'DeliverableExtended',
  SUBMITTED: 'DeliverableSubmitted',
  CHANGES: 'DeliverableChangesRequested',
  APPROVED: 'DeliverableApproved',
  FULFILLED: 'AgreementFulfilled',
  BREACHED: 'AgreementBreached',
  CANCELLED: 'AgreementCancelled',
} as const;
const A = COLLABORATION_ACTIVITIES;
/** What one transaction wrote at the same instant is told in this order. */
const ORDER: string[] = Object.values(A);

type Actor = 'COMERCIO' | 'CREADOR' | 'PLATAFORMA' | 'SISTEMA';

/** What each entry of the trail is, and whose it is when the entry does not say it. */
const BY_ACTION: Record<string, [string, Actor]> = {
  ACUERDO_PROPUESTO: [A.PROPOSED, 'COMERCIO'],
  ACUERDO_CONTRAPROPUESTO: [A.COUNTERED, 'CREADOR'],
  ACUERDO_ACEPTADO: [A.ACCEPTED, 'CREADOR'],
  ACUERDO_RECHAZADO: [A.REJECTED, 'CREADOR'],
  ACUERDO_RETIRADO: [A.WITHDRAWN, 'COMERCIO'],
  ACUERDO_INICIADO: [A.STARTED, 'SISTEMA'],
  ACUERDO_CUMPLIDO: [A.FULFILLED, 'SISTEMA'],
  ACUERDO_INCUMPLIDO: [A.BREACHED, 'COMERCIO'],
  ACUERDO_CANCELADO: [A.CANCELLED, 'COMERCIO'],
  ENTREGABLE_ENVIADO: [A.SUBMITTED, 'CREADOR'],
  ENTREGABLE_APROBADO: [A.APPROVED, 'COMERCIO'],
  ENTREGABLE_CAMBIOS: [A.CHANGES, 'COMERCIO'],
  ENTREGABLE_EXTENDIDO: [A.EXTENDED, 'COMERCIO'],
  ENTREGABLE_VENCIDO: [A.OVERDUE, 'SISTEMA'],
};

export interface CollaborationEvent {
  /** The agreement. */
  caseId: string;
  campaignId: string;
  activity: string;
  at: Date;
  actor: string;
  /** The agreement itself, or one of its deliverables. */
  entityId: string;
  source: string;
}
export interface CollaborationTrailRow {
  id: string;
  entidadId: string | null;
  accion: string;
  fechaHora: Date;
  valoresPosteriores: unknown;
}
export interface AgreementCase {
  id: string;
  campaignId: string;
  Deliverable: { id: string }[];
}

export function buildCollaborationsEventLog(
  trail: CollaborationTrailRow[],
  agreements: AgreementCase[],
): CollaborationEvent[] {
  const caseOf = new Map(
    agreements.flatMap((a) => [a.id, ...a.Deliverable.map((d) => d.id)].map((id) => [id, a])),
  );
  return trail
    .flatMap((row) => {
      const known = BY_ACTION[row.accion];
      const agreement = row.entidadId ? caseOf.get(row.entidadId) : undefined;
      if (!known || !agreement) return [];
      const [activity, usual] = known;
      const after = (row.valoresPosteriores ?? {}) as { por?: string; estado?: string };
      const event: CollaborationEvent = {
        caseId: agreement.id,
        campaignId: agreement.campaignId,
        activity,
        at: row.fechaHora,
        actor: after.por ?? usual,
        entityId: row.entidadId as string,
        source: `AuditLog:${row.id}`,
      };
      // Accepted once its first day was here: it started in the same step (§36).
      return activity === A.ACCEPTED && after.estado === 'EN_CURSO'
        ? [event, { ...event, activity: A.STARTED, actor: 'SISTEMA' }]
        : [event];
    })
    .sort(
      (a, b) =>
        a.caseId.localeCompare(b.caseId) ||
        a.at.getTime() - b.at.getTime() ||
        ORDER.indexOf(a.activity) - ORDER.indexOf(b.activity),
    );
}

const HOUR_MS = 60 * 60_000;
/** §28: a review that takes longer than this is a bottleneck. */
export const SLOW_REVIEW_HOURS = 3 * 24;
export const share = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : 0;
const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR_MS;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 10) / 10;
}

/** How long its acceptance took, and whether it was accepted by who made the offer. */
function acceptance(events: CollaborationEvent[]) {
  const at = events.findIndex((e) => e.activity === A.ACCEPTED);
  if (at < 0) return { hoursToAccept: undefined, outOfTurn: 0 };
  const before = events.slice(0, at);
  const proposed = before.find((e) => e.activity === A.PROPOSED);
  const lastOffer = before
    .filter((e) => e.activity === A.PROPOSED || e.activity === A.COUNTERED)
    .at(-1);
  return {
    hoursToAccept: proposed && hoursBetween(proposed.at, events[at].at),
    outOfTurn: !lastOffer || lastOffer.actor === events[at].actor ? 1 : 0,
  };
}

const ENDINGS = new Set<string>([A.FULFILLED, A.BREACHED, A.CANCELLED]);

/** How long the business took to answer each sending, and what it approved with none. */
function reviewsOf(events: CollaborationEvent[], now: Date) {
  const sentAt = new Map<string, Date>();
  const reviews: number[] = [];
  let unsent = 0;
  for (const e of events) {
    if (e.activity === A.SUBMITTED) sentAt.set(e.entityId, e.at);
    if (e.activity !== A.APPROVED && e.activity !== A.CHANGES) continue;
    const sent = sentAt.get(e.entityId);
    if (sent) reviews.push(hoursBetween(sent, e.at));
    else if (e.activity === A.APPROVED) unsent += 1;
    sentAt.delete(e.entityId);
  }
  // Still waiting for the business: not a review yet, but it can already be a slow one.
  const ended = events.some((e) => ENDINGS.has(e.activity));
  const waiting = ended ? [] : [...sentAt.values()].map((at) => hoursBetween(at, now));
  const slow = [...reviews, ...waiting].filter((h) => h > SLOW_REVIEW_HOURS).length;
  return { reviews, unsent, slow };
}

/** §28: how long each side takes, how agreements end, and what should never happen. */
export function collaborationsAnalysis(
  log: CollaborationEvent[],
  deliverables: { enviado: boolean; tarde: boolean }[],
  now: Date,
) {
  const cases = new Map<string, CollaborationEvent[]>();
  for (const e of log) {
    const events = cases.get(e.caseId);
    if (events) events.push(e);
    else cases.set(e.caseId, [e]);
  }
  const followed = [...cases.values()].map((events) => ({
    ...acceptance(events),
    ...reviewsOf(events, now),
  }));
  const sum = (of: (c: (typeof followed)[number]) => number) =>
    followed.reduce((total, c) => total + of(c), 0);
  const count = (activity: string, actor?: string) =>
    log.filter((e) => e.activity === activity && (!actor || e.actor === actor)).length;

  const variants = new Map<string, number>();
  for (const events of cases.values()) {
    // The agreement's own steps: with each deliverable's, no two cases would be alike.
    const path = events
      .filter((e) => e.entityId === e.caseId)
      .map((e) => e.activity)
      .join(' > ');
    variants.set(path, (variants.get(path) ?? 0) + 1);
  }
  const accepted = count(A.ACCEPTED);
  const sent = deliverables.filter((d) => d.enviado);
  const late = sent.filter((d) => d.tarde).length;
  return {
    horasHastaAceptar: median(followed.flatMap((c) => c.hoursToAccept ?? [])),
    contrapropuestas: count(A.COUNTERED),
    aceptados: accepted,
    entregasATiempo: sent.length - late,
    entregasTarde: late,
    horasDeRevision: median(followed.flatMap((c) => c.reviews)),
    revisionesLentas: sum((c) => c.slow),
    porcentajeIncumplidos: share(count(A.BREACHED), accepted),
    porcentajeCanceladosPorComercio: share(count(A.CANCELLED, 'COMERCIO'), accepted),
    porcentajeCanceladosPorCreador: share(count(A.CANCELLED, 'CREADOR'), accepted),
    conformidad: {
      aceptadosSinTurno: sum((c) => c.outOfTurn),
      aprobadosSinEnvio: sum((c) => c.unsent),
    },
    variantes: [...variants]
      .map(([secuencia, acuerdos]) => ({ secuencia, acuerdos }))
      .sort((a, b) => b.acuerdos - a.acuerdos || a.secuencia.localeCompare(b.secuencia)),
  };
}
