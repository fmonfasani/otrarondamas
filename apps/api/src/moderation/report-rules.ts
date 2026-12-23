import { BadRequestException } from '@nestjs/common';

/**
 * OR-B4-065 «Reportar» — the rules that need no database: what can be reported, the reasons to
 * pick from in each case and what a report leads to suspend.
 */
export const REPORT_KINDS = ['TIENDA', 'PRODUCTO', 'CHAT', 'CREADOR'] as const;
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
};

/** What Wapsell would suspend: a store (also for its chats), a product or a creator's profile. */
export type Subject = 'TIENDA' | 'PRODUCTO' | 'CREADOR';
export const SUBJECT_OF: Readonly<Record<ReportKind, Subject>> = {
  TIENDA: 'TIENDA',
  CHAT: 'TIENDA',
  PRODUCTO: 'PRODUCTO',
  CREADOR: 'CREADOR',
};

export function subjectOf(report: ReportTarget): { sobre: Subject; id: string } {
  const sobre = SUBJECT_OF[report.tipo as ReportKind];
  const id = { TIENDA: report.comercioId, PRODUCTO: report.productoId, CREADOR: report.creadorId };
  return { sobre, id: id[sobre] as string };
}

/** The reports about the same subject: the store's and its chats' count together. */
export function reportsAbout({ sobre, id }: { sobre: Subject; id: string }) {
  if (sobre === 'PRODUCTO') return { tipo: 'PRODUCTO', productoId: id };
  if (sobre === 'CREADOR') return { tipo: 'CREADOR', creadorId: id };
  return { tipo: { in: ['TIENDA', 'CHAT'] }, comercioId: id };
}
