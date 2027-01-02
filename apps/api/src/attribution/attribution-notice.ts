import { escapeHtml } from '../common/escape-html';

/** Where the creator answers (ATR-V04), on the customers' app. */
export const PROPOSALS_PATH = '/cuenta/red/codigos';

/** SSD-ATR-001 — what a creator reads when a business proposes them a code. */
export function proposalNotice(input: {
  nombre: string;
  comercio: string;
  codigo: string;
  site: string;
}) {
  const comercio = escapeHtml(input.comercio);
  const codigo = escapeHtml(input.codigo);
  return {
    push: {
      title: `${input.comercio} te propone un código`,
      body: `Es ${input.codigo}. Entrá para aceptarlo o rechazarlo.`,
      url: PROPOSALS_PATH,
      tag: 'atribucion-propuesta',
    },
    email: {
      subject: `${input.comercio} te propone un código`,
      html: `<div style="font-family:Inter,Arial,sans-serif;color:#141413;max-width:520px">
  <p>Hola ${escapeHtml(input.nombre)},</p>
  <p><b>${comercio}</b> te propone el código <b>${codigo}</b> para que lo compartas con tu gente.</p>
  <p>Si lo aceptás, el negocio ve cuánto vendés con tu código. Vos ves el monto y la fecha de cada venta, nunca quién compró.</p>
  <p><a href="${escapeHtml(input.site + PROPOSALS_PATH)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#f68677;color:#141413;text-decoration:none;font-weight:600">Ver la propuesta</a></p>
  <p style="color:#77736d;font-size:12px">Te avisamos porque tenés activado «Hago contenido» en Wapsell. Si no te interesa, podés rechazarla.</p>
</div>`,
    },
  };
}
