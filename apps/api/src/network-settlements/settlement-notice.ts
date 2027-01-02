import { escapeHtml } from '../common/escape-html';

/** SSD-STL-001 §25 — what each party is told about. The first three are of one account. */
export type AccountNotice = 'PAGO_INFORMADO' | 'CONFIRMADO' | 'NO_RECIBIDO';
/** These two go to the business, one message for all its accounts. */
export type DueNotice = 'A_PAGAR' | 'RECORDATORIO';

const accounts = (n: number) => (n === 1 ? 'una cuenta' : `${n} cuentas`);

const OF_ACCOUNT: Record<AccountNotice, (who: string) => [title: string, whatNow: string]> = {
  PAGO_INFORMADO: (who) => [`${who} informó que te pagó`, 'Fijate si te llegó y confirmalo.'],
  CONFIRMADO: (who) => [`${who} confirmó que le llegó el pago`, 'Mirá cómo quedó la cuenta.'],
  NO_RECIBIDO: (who) => [
    `${who} avisó que no le llegó el pago`,
    'Mirá el motivo y hablalo por el chat.',
  ],
};
const PAY = 'Pagá por tu medio habitual y después informalo en Wapsell.';
const OF_DUE: Record<DueNotice, (n: number) => string> = {
  A_PAGAR: (n) => `Tenés ${accounts(n)} con creadores para pagar`,
  RECORDATORIO: (n) => `Hace más de 30 días que tenés ${accounts(n)} con creadores sin pagar`,
};

const TO_CREATOR = 'Te avisamos porque tenés activado «Hago contenido» en Wapsell.';
const TO_BUSINESS = 'Te avisamos porque en tu negocio te ocupás de las cuentas con creadores.';

/** No amounts, references or reasons travel here: they are read inside Wapsell. */
function notice(input: {
  title: string;
  about?: string;
  whatNow: string;
  url: string;
  tag: string;
  site: string;
  why: string;
}) {
  const { title, about, whatNow, url, tag } = input;
  return {
    push: { title, body: [about, whatNow].filter(Boolean).join(' '), url, tag },
    email: {
      subject: title,
      htmlFor: (
        nombre: string,
      ) => `<div style="font-family:Inter,Arial,sans-serif;color:#141413;max-width:520px">
  <p>Hola ${escapeHtml(nombre)},</p>
  <p><b>${escapeHtml(title)}</b>.${about ? ` ${escapeHtml(about)}` : ''}</p>
  <p>${escapeHtml(whatNow)}</p>
  <p><a href="${escapeHtml(input.site + url)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#f68677;color:#141413;text-decoration:none;font-weight:600">Ver la cuenta</a></p>
  <p style="color:#77736d;font-size:12px">Wapsell no cobra ni paga: lo arreglan entre ustedes. ${input.why}</p>
</div>`,
    },
  };
}
export type Notice = ReturnType<typeof notice>;

/** `who` is the other party, as the reader knows them; `month`, «diciembre de 2026». */
export function accountNotice(input: {
  event: AccountNotice;
  who: string;
  month: string;
  businessId: string;
  id: string;
  site: string;
}): Notice {
  const [title, whatNow] = OF_ACCOUNT[input.event](input.who);
  const toCreator = input.event === 'PAGO_INFORMADO';
  return notice({
    title,
    about: `Cuenta de ${input.month}.`,
    whatNow,
    url: toCreator
      ? `/cuenta/red/cobros/${input.businessId}/${input.id}`
      : `/panel/liquidaciones/${input.id}`,
    tag: `liquidacion-${input.id}`,
    site: input.site,
    why: toCreator ? TO_CREATOR : TO_BUSINESS,
  });
}

export const dueNotice = (event: DueNotice, ids: string[], site: string): Notice =>
  notice({
    title: OF_DUE[event](ids.length),
    whatNow: PAY,
    url:
      ids.length === 1 ? `/panel/liquidaciones/${ids[0]}` : '/panel/liquidaciones?estado=A_PAGAR',
    tag: `liquidaciones-${event}`,
    site,
    why: TO_BUSINESS,
  });
