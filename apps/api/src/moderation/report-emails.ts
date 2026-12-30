import { escapeHtml } from '../auth/comprador/comprador.service';
import { REASONS, type Reason, type Subject } from './report-rules';

/** Where a person writes to when they think Wapsell got it wrong (as in the terms). */
const CONTACT = 'admin@wapsell.com';

const frame = (title: string, ...lines: string[]) =>
  `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;color:#141413">
  <h1 style="font-size:22px">${escapeHtml(title)}</h1>
  ${lines.join('\n  ')}
</div>`;
const p = (text: string) => `<p>${escapeHtml(text)}</p>`;
const quote = (text: string) =>
  `<blockquote style="margin:0;padding:8px 14px;border-left:3px solid #d9d7cf;white-space:pre-line">${escapeHtml(text)}</blockquote>`;
const button = (link: string, text: string) =>
  `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${escapeHtml(text)}</a></p>`;
const small = (text: string) => `<p style="font-size:12px;color:#6b6a65">${escapeHtml(text)}</p>`;

/** One line, whatever someone wrote as a name: it goes in the subject. */
const oneLine = (text: string) => text.replaceAll(/\s+/g, ' ').trim().slice(0, 80);

/** A subject as people name it: «la tienda Kiosco Sol», «el producto Yerba (Kiosco Sol)». */
export function subjectName(sobre: Subject, nombre: string, tienda: string | null) {
  if (sobre === 'TIENDA') return `la tienda ${nombre}`;
  if (sobre === 'CREADOR') return `el perfil de ${nombre}`;
  if (sobre === 'CLIENTE') return `la cuenta de ${nombre}`;
  if (sobre === 'OPINION') return `la opinión de ${nombre}${tienda ? ` en ${tienda}` : ''}`;
  return `el producto ${nombre}${tienda ? ` (${tienda})` : ''}`;
}

/** To Wapsell: something was reported. Who did it is only on the screen, never in the email. */
export function newReportEmail(input: {
  sobre: Subject;
  nombre: string;
  tienda: string | null;
  chat: boolean;
  motivo: Reason;
  detalle: string;
  link: string;
}) {
  const what = subjectName(input.sobre, input.nombre, input.tienda);
  return {
    subject: `Reportaron ${oneLine(what)}`,
    html: frame(
      `Reportaron ${what}`,
      ...(input.chat ? [p('Lo reportaron desde el chat.')] : []),
      p(`Motivo: ${REASONS[input.motivo]}`),
      ...(input.detalle ? [quote(input.detalle)] : []),
      button(input.link, 'Ver el reporte'),
      small('Ahí ves qué se reportó y quién, y podés suspender o descartar.'),
    ),
  };
}

const WHAT_CHANGES: Readonly<Record<Subject, readonly string[]>> = {
  TIENDA: [
    'Tu tienda y tus productos dejaron de verse en Wapsell, y no entran pedidos ni clientes nuevos.',
    'Tu panel sigue funcionando: terminá los pedidos en curso y respondé a quien te escriba.',
  ],
  PRODUCTO: ['Ese producto dejó de verse en tu tienda y no se puede volver a publicar.'],
  CREADOR: [
    'Tu perfil dejó de verse y por ahora no podés escribirles a los negocios. Tus chats se pueden leer.',
    'Tu cuenta para comprar sigue igual.',
  ],
  CLIENTE: [
    'Por ahora no podés escribirles a las tiendas de Wapsell. Tus chats se pueden leer.',
    'Tus pedidos siguen su curso y podés seguir comprando.',
  ],
  OPINION: [
    'Tu comentario dejó de verse en la tienda. Las estrellas que pusiste siguen contando.',
    'Podés seguir comprando y opinando de tus otras compras.',
  ],
};

/** To the reported one: what happened, why, and what goes on. Never who reported. */
export function suspendedEmail(sobre: Subject, nombre: string, tienda: string | null, why: string) {
  const what = subjectName(sobre, nombre, tienda);
  return {
    subject: `Wapsell suspendió ${oneLine(what)}`,
    html: frame(
      `Wapsell suspendió ${what}`,
      p(`Motivo: ${why}`),
      ...WHAT_CHANGES[sobre].map(p),
      p(`Si creés que es un error, escribinos a ${CONTACT}.`),
    ),
  };
}

const WHAT_RETURNS: Readonly<Record<Subject, string>> = {
  TIENDA: 'Tu tienda y tus productos vuelven a verse en Wapsell, y podés recibir pedidos nuevos.',
  PRODUCTO: 'Ya podés volver a publicarlo desde Productos.',
  CREADOR:
    'Ya podés escribirles a los negocios. Tu perfil quedó privado: publicalo cuando quieras.',
  CLIENTE: 'Ya podés volver a escribirles a las tiendas.',
  OPINION: 'Tu comentario vuelve a verse en la tienda.',
};

export function liftedEmail(sobre: Subject, nombre: string, tienda: string | null) {
  const what = subjectName(sobre, nombre, tienda);
  return {
    subject: `Wapsell levantó la suspensión: ${oneLine(what)}`,
    html: frame(`Wapsell levantó la suspensión de ${what}`, p(WHAT_RETURNS[sobre])),
  };
}
