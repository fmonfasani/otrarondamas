import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/**
 * OR-B4-065 «Reportar» — the rules that need no database: what can be reported, the reasons to
 * pick from in each case and what a report leads to suspend. PERSONA (OR-B4-067) is whom a team
 * reports from a chat: a customer or a creator. OPINION (OR-B4-076) is a customer's comment.
 */
export const REPORT_KINDS = [
  'TIENDA',
  'PRODUCTO',
  'CHAT',
  'CREADOR',
  'PERSONA',
  'OPINION',
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** The reasons, in the words of whoever reports (the web shows the same ones, utils/reportes.ts). */
export const REASONS = {
  OFENSIVO: 'Contenido ofensivo o sexual',
  ACOSO: 'Acoso o amenazas',
  SUPLANTACION: 'Se hace pasar por otra persona o marca',
  ESTAFA: 'Estafa o engaño',
  PROHIBIDO: 'Vende algo prohibido o peligroso',
  SPAM: 'Mensajes que no pedí',
  OTRO: 'Otro motivo',
} as const;
export type Reason = keyof typeof REASONS;

export const REASONS_OF: Readonly<Record<ReportKind, readonly Reason[]>> = {
  TIENDA: ['ESTAFA', 'PROHIBIDO', 'SUPLANTACION', 'OFENSIVO', 'OTRO'],
  PRODUCTO: ['PROHIBIDO', 'ESTAFA', 'OFENSIVO', 'SUPLANTACION', 'OTRO'],
  CHAT: ['ACOSO', 'OFENSIVO', 'ESTAFA', 'SPAM', 'OTRO'],
  CREADOR: ['OFENSIVO', 'SUPLANTACION', 'ACOSO', 'ESTAFA', 'OTRO'],
  PERSONA: ['ACOSO', 'OFENSIVO', 'ESTAFA', 'SPAM', 'SUPLANTACION', 'OTRO'],
  OPINION: ['OFENSIVO', 'ACOSO', 'ESTAFA', 'SUPLANTACION', 'OTRO'],
};

export const DETAIL_MAX = 1000;
/** Reports one person may send in 24 hours. */
export const REPORTS_PER_DAY = 10;
/** Newest messages copied with the report of a chat. */
export const CHAT_COPY = 30;

/** The reason and the text of a report, checked; throws with what to correct. */
export function reasonOf(kind: ReportKind, reason: string, detail: string | undefined) {
  if (!(REASONS_OF[kind] as readonly string[]).includes(reason))
    throw new BadRequestException('Elegí un motivo.');
  const detalle = (detail ?? '').trim().slice(0, DETAIL_MAX);
  if (reason === 'OTRO' && !detalle) throw new BadRequestException('Contanos qué pasó.');
  return { motivo: reason as Reason, detalle };
}

/** Why Wapsell suspends, which the suspended one reads: something that explains it. */
export function suspensionReason(text: string): string {
  const why = text.trim();
  if (why.length < 10)
    throw new BadRequestException('Escribí por qué: lo va a leer quien quede suspendido.');
  return why;
}

export type ReportTarget = {
  tipo: string;
  comercioId: string | null;
  productoId: string | null;
  creadorId: string | null;
  /** The customer a team reported, and the buyer they are when they have a Wapsell account. */
  reportadoId: string | null;
  /** The customer's comment that was reported. */
  opinionId: string | null;
  Reportado: { compradorId: string | null } | null;
};

/**
 * What Wapsell would suspend: a store (also for its chats), a product, a creator's profile, a
 * customer, who can no longer write in any chat, or a customer's comment.
 */
export type Subject = 'TIENDA' | 'PRODUCTO' | 'CREADOR' | 'CLIENTE' | 'OPINION';

/** The same buyer in several stores is one person; without an account, that store's customer. */
export function subjectOf(report: ReportTarget): { sobre: Subject; id: string } {
  if (report.creadorId) return { sobre: 'CREADOR', id: report.creadorId };
  if (report.reportadoId)
    return { sobre: 'CLIENTE', id: report.Reportado?.compradorId ?? report.reportadoId };
  if (report.opinionId) return { sobre: 'OPINION', id: report.opinionId };
  if (report.productoId) return { sobre: 'PRODUCTO', id: report.productoId };
  return { sobre: 'TIENDA', id: report.comercioId as string };
}

/** The reports about the same subject: the store's and its chats' count together. */
export function reportsAbout({
  sobre,
  id,
}: {
  sobre: Subject;
  id: string;
}): Prisma.ReporteWhereInput {
  if (sobre === 'PRODUCTO') return { tipo: 'PRODUCTO', productoId: id };
  if (sobre === 'OPINION') return { tipo: 'OPINION', opinionId: id };
  if (sobre === 'CREADOR') return { creadorId: id };
  if (sobre === 'CLIENTE')
    return { tipo: 'PERSONA', Reportado: { OR: [{ id }, { compradorId: id }] } };
  return { tipo: { in: ['TIENDA', 'CHAT'] }, comercioId: id };
}
