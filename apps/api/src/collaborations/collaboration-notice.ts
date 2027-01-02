import type { Permission } from '../authorization/canonical-permissions';
import { escapeHtml } from '../common/escape-html';
import type { Party } from './collaboration-rules';

/** SSD-COL-001 §25 — what the other party is told about; also how it ends, so nobody keeps working. */
export type NoticeEvent =
  | 'PROPUESTA'
  | 'CONTRAPROPUESTA'
  | 'ACEPTADO'
  | 'CANCELADO'
  | 'INCUMPLIDO'
  | 'ENVIADO'
  | 'CAMBIOS'
  | 'APROBADO'
  | 'CUMPLIDO'
  | 'VENCIDO';

/** Who in the business may do something about it. */
export const permissionFor = (event: NoticeEvent): Permission =>
  event === 'ENVIADO' ? 'CAMPAIGNS_APPROVE_DELIVERABLES' : 'CAMPAIGNS_MANAGE';

type Words = (who: string) => [title: string, whatNow: string];

/** `who` is the other party, as the reader knows them. */
const WORDS: Record<NoticeEvent, Words> = {
  PROPUESTA: (who) => [`${who} te propone una campaña`, 'Mirá las condiciones y respondé.'],
  CONTRAPROPUESTA: (who) => [
    `${who} cambió las condiciones`,
    'Mirá la nueva propuesta y respondé.',
  ],
  ACEPTADO: (who) => [`${who} aceptó el acuerdo`, 'Mirá las fechas y las publicaciones acordadas.'],
  CANCELADO: (who) => [`${who} canceló el acuerdo`, 'Mirá el motivo.'],
  INCUMPLIDO: (who) => [`${who} dio el acuerdo por incumplido`, 'Mirá el motivo.'],
  ENVIADO: (who) => [`${who} mandó una publicación`, 'Revisala: podés aprobarla o pedir cambios.'],
  CAMBIOS: (who) => [
    `${who} te pidió cambios`,
    'Mirá el comentario y volvé a mandar la publicación.',
  ],
  APROBADO: (who) => [`${who} aprobó tu publicación`, 'Mirá qué falta entregar.'],
  CUMPLIDO: (who) => [`${who} aprobó todo`, 'El acuerdo quedó cumplido.'],
  VENCIDO: () => ['Se venció el plazo de una publicación', 'Mirá cuál es y qué se puede hacer.'],
};

/** Where each party reads it: the customers' app (COL-V08) or the panel (COL-V05). */
export const pathFor = (to: Party, campaignId: string, agreementId: string) =>
  to === 'CREADOR'
    ? `/cuenta/red/colaboraciones/${agreementId}`
    : `/panel/campanas/${campaignId}?a=${agreementId}`;

/** What people wrote (notes, comments, reasons) never travels here: it is read inside Wapsell. */
export function collaborationNotice(input: {
  event: NoticeEvent;
  to: Party;
  who: string;
  campana: string;
  agreementId: string;
  campaignId: string;
  site: string;
}) {
  const [title, whatNow] = WORDS[input.event](input.who);
  const url = pathFor(input.to, input.campaignId, input.agreementId);
  const why =
    input.to === 'CREADOR'
      ? 'Te avisamos porque tenés activado «Hago contenido» en Wapsell.'
      : 'Te avisamos porque en tu negocio te ocupás de las campañas.';
  return {
    push: {
      title,
      body: `Campaña «${input.campana}». ${whatNow}`,
      url,
      tag: `colaboracion-${input.agreementId}`,
    },
    email: {
      subject: title,
      htmlFor: (
        nombre: string,
      ) => `<div style="font-family:Inter,Arial,sans-serif;color:#141413;max-width:520px">
  <p>Hola ${escapeHtml(nombre)},</p>
  <p><b>${escapeHtml(title)}</b>, en la campaña «${escapeHtml(input.campana)}».</p>
  <p>${escapeHtml(whatNow)}</p>
  <p><a href="${escapeHtml(input.site + url)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#f68677;color:#141413;text-decoration:none;font-weight:600">Ver el acuerdo</a></p>
  <p style="color:#77736d;font-size:12px">${why}</p>
</div>`,
    },
  };
}
