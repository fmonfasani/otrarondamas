import type { Prisma } from '@prisma/client';
import { argentinaToday } from '../payments/payments-query.service';
import { measured, toDay } from './collaboration-rules';

/** An agreement with every version of its terms, the newest first, and its deliverables. */
export const AGREEMENT = {
  id: true,
  businessId: true,
  campaignId: true,
  creadorUserId: true,
  codeId: true,
  estado: true,
  version: true,
  turno: true,
  aceptadoAt: true,
  canceladoPor: true,
  motivoCodigo: true,
  motivoTexto: true,
  createdAt: true,
  updatedAt: true,
  AgreementTerms: {
    select: {
      version: true,
      desde: true,
      hasta: true,
      honorarioTipo: true,
      honorarioMonto: true,
      honorarioPorcentaje: true,
      notas: true,
      autor: true,
      createdAt: true,
    },
    orderBy: { version: 'desc' },
  },
  Deliverable: {
    select: {
      id: true,
      orden: true,
      tipo: true,
      descripcion: true,
      fechaLimite: true,
      extensiones: true,
      estado: true,
      evidenciaUrl: true,
      comentarioRevision: true,
      enviadoAt: true,
      revisadoAt: true,
    },
    orderBy: { orden: 'asc' },
  },
} satisfies Prisma.CampaignAgreementSelect;
export type AgreementRow = Prisma.CampaignAgreementGetPayload<{ select: typeof AGREEMENT }>;

const termsView = (t: AgreementRow['AgreementTerms'][number]) => ({
  ...t,
  desde: toDay(t.desde),
  hasta: toDay(t.hasta),
  honorarioMonto: t.honorarioMonto?.toFixed(2) ?? null,
  honorarioPorcentaje: t.honorarioPorcentaje?.toFixed(2) ?? null,
});

const deliverableView = (d: AgreementRow['Deliverable'][number]) => ({
  ...d,
  fechaLimite: toDay(d.fechaLimite),
  /** Sent after its deadline (UC-COL-04). */
  tarde: d.enviadoAt !== null && argentinaToday(d.enviadoAt) > toDay(d.fechaLimite),
});

/** What both parties see. The ids of the person, the business and the code stay here. */
export function agreementView(a: AgreementRow) {
  const versiones = a.AgreementTerms.map(termsView);
  return {
    id: a.id,
    estado: a.estado,
    version: a.version,
    turno: a.turno,
    aceptadoAt: a.aceptadoAt,
    canceladoPor: a.canceladoPor,
    motivoCodigo: a.motivoCodigo,
    motivoTexto: a.motivoTexto,
    createdAt: a.createdAt,
    terminos: versiones[0],
    versiones,
    entregables: a.Deliverable.map(deliverableView),
  };
}

/** The days it takes of its creator (BR-COL-003); null if it never came to be. */
export const windowOf = (a: Pick<AgreementRow, 'estado' | 'updatedAt' | 'AgreementTerms'>) =>
  measured(
    { desde: toDay(a.AgreementTerms[0].desde), hasta: toDay(a.AgreementTerms[0].hasta) },
    { estado: a.estado, cerrado: argentinaToday(a.updatedAt) },
  );
