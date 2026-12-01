/**
 * OR-B4-059 — ARCA's «Consulta a Padrón Alcance 13» (ws_sr_padron_a13, manual v1.4 of
 * 14/08/2026): the SOAP requests and the reading of its answers. No dependencies, so it is
 * unit-testable.
 */
import { escapeXml, tag, unescapeXml, type Ticket } from './arca-xml';

export const A13_SERVICE = 'ws_sr_padron_a13';
export const A13_URLS = {
  homo: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA13',
  prod: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA13',
};

/** Only what OR-B4-059 keeps or decides with: never the addresses, the activity or the birth date. */
export type A13Person = {
  cuil: string;
  nombre: string;
  apellido: string;
  activo: boolean;
  fallecido: boolean;
};

export type A13Ids = { kind: 'ids'; ids: string[] } | { kind: 'missing' } | { kind: 'unavailable' };
export type A13PersonAnswer =
  { kind: 'person'; person: A13Person } | { kind: 'missing' } | { kind: 'unavailable' };

const envelope = (method: string, ticket: Ticket, cuitRepresentada: string, inner: string) =>
  '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
  'xmlns:a13="http://a13.soap.ws.server.puc.sr/"><soapenv:Header/><soapenv:Body>' +
  `<a13:${method}><token>${escapeXml(ticket.token)}</token><sign>${escapeXml(ticket.sign)}</sign>` +
  `<cuitRepresentada>${cuitRepresentada}</cuitRepresentada>${inner}</a13:${method}>` +
  '</soapenv:Body></soapenv:Envelope>';

export const idsByDocumentRequest = (ticket: Ticket, cuitRepresentada: string, dni: string) =>
  envelope(
    'getIdPersonaListByDocumento',
    ticket,
    cuitRepresentada,
    `<documento>${dni}</documento>`,
  );

/** getPersonaV2 also answers an INACTIVO key (getPersona would fail). */
export const personRequest = (ticket: Ticket, cuitRepresentada: string, cuil: string) =>
  envelope('getPersonaV2', ticket, cuitRepresentada, `<idPersona>${cuil}</idPersona>`);

/** «…es inexistente» / «no existe…»: ARCA has no such person; any other fault is an outage. */
const isMissing = (fault: string) => /inexistente|no existe/i.test(fault);

export function parseIds(xml: string): A13Ids {
  const fault = tag(xml, 'faultstring');
  if (fault) return isMissing(fault) ? { kind: 'missing' } : { kind: 'unavailable' };
  const ret = /<(?:\w+:)?idPersonaListReturn>([\s\S]*?)<\/(?:\w+:)?idPersonaListReturn>/.exec(
    xml,
  )?.[1];
  if (ret === undefined) return { kind: 'unavailable' };
  const ids = [...ret.matchAll(/<(?:\w+:)?idPersona>(\d{11})<\/(?:\w+:)?idPersona>/g)].map(
    (m) => m[1],
  );
  return ids.length ? { kind: 'ids', ids: [...new Set(ids)] } : { kind: 'missing' };
}

export function parsePerson(xml: string): A13PersonAnswer {
  const fault = tag(xml, 'faultstring');
  if (fault) return isMissing(fault) ? { kind: 'missing' } : { kind: 'unavailable' };
  const persona = /<(?:\w+:)?persona>([\s\S]*?)<\/(?:\w+:)?persona>/.exec(xml)?.[1];
  if (!persona) return { kind: 'unavailable' };
  // The <domicilio> blocks have no nombre/apellido/estadoClave of their own, but are dropped
  // anyway so nothing of an address is ever read.
  const own = persona.replace(/<(?:\w+:)?domicilio>[\s\S]*?<\/(?:\w+:)?domicilio>/g, '');
  const text = (name: string) => unescapeXml(tag(own, name) ?? '').trim();
  return {
    kind: 'person',
    person: {
      cuil: text('idPersona'),
      nombre: text('nombre'),
      apellido: text('apellido'),
      activo: text('estadoClave').toUpperCase() === 'ACTIVO',
      fallecido: Boolean(text('fechaFallecimiento')),
    },
  };
}
