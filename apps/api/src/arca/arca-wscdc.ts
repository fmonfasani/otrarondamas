/**
 * Plan v2 stage F — ARCA's «Constatación de Comprobantes» (WSCDC), method ComprobanteConstatar,
 * as the official developer manual v0.4 (01-12-2025) describes it
 * (arca.gob.ar/ws/WSCDCV1/WSCDC-manual-desarrollador-v4.pdf): it gets the header of a receipt
 * (issuer, point of sale, type, number, date, total and authorization code) and answers «A»
 * (authorized, maybe with observations) or «R» (rejected, with observations or errors). It never
 * returns the lines. The WSAA service is `wscdc`. Pure functions, so they are unit-testable.
 */
import { escapeXml, unescapeXml } from './arca-xml';
import type { Ticket } from './arca-xml';

export const WSCDC_SERVICE = 'wscdc';
export const WSCDC_URLS = {
  homo: 'https://wswhomo.afip.gob.ar/WSCDC/service.asmx',
  prod: 'https://servicios1.arca.gob.ar/WSCDC/service.asmx',
};
// The XML namespace ARCA's WSDL declares: an identifier that is never fetched, so it stays http.
const NAMESPACE = 'http://servicios1.afip.gob.ar/wscdc/'; // NOSONAR
export const WSCDC_ACTION = `${NAMESPACE}ComprobanteConstatar`;

export type ReceiptKind = 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO';

/**
 * ARCA's receipt type (CbteTipo) for a kind and a letter: the same table the QR reader uses
 * (purchases/arca-qr.ts). Remitos, letter X and the MiPyME credit invoices (201 and up, which the
 * document does not tell apart) have none.
 */
const CODES: Record<string, Partial<Record<ReceiptKind, number>>> = {
  A: { FACTURA: 1, NOTA_DEBITO: 2, NOTA_CREDITO: 3 },
  B: { FACTURA: 6, NOTA_DEBITO: 7, NOTA_CREDITO: 8 },
  C: { FACTURA: 11, NOTA_DEBITO: 12, NOTA_CREDITO: 13 },
  E: { FACTURA: 19, NOTA_DEBITO: 20, NOTA_CREDITO: 21 },
  M: { FACTURA: 51, NOTA_DEBITO: 52, NOTA_CREDITO: 53 },
};

export function receiptTypeCode(kind: ReceiptKind, letter: string): number | null {
  return CODES[letter.toUpperCase()]?.[kind] ?? null;
}

export interface ReceiptToCheck {
  cuitEmisor: string;
  puntoVenta: number;
  tipo: number;
  numero: number;
  /** The receipt's date, YYYY-MM-DD. */
  fecha: string;
  importe: number;
  cae: string;
}

/** The ComprobanteConstatar request (manual §2.2.2). The receiver's document is optional: left out. */
export function constatarRequest(ticket: Ticket, cuit: string, receipt: ReceiptToCheck): string {
  return (
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Header/>' +
    `<soapenv:Body><ComprobanteConstatar xmlns="${NAMESPACE}">` +
    `<Auth><Token>${escapeXml(ticket.token)}</Token><Sign>${escapeXml(ticket.sign)}</Sign>` +
    `<Cuit>${cuit}</Cuit></Auth>` +
    '<CmpReq><CbteModo>CAE</CbteModo>' +
    `<CuitEmisor>${receipt.cuitEmisor}</CuitEmisor><PtoVta>${receipt.puntoVenta}</PtoVta>` +
    `<CbteTipo>${receipt.tipo}</CbteTipo><CbteNro>${receipt.numero}</CbteNro>` +
    `<CbteFch>${receipt.fecha.replaceAll('-', '')}</CbteFch>` +
    `<ImpTotal>${receipt.importe.toFixed(2)}</ImpTotal>` +
    `<CodAutorizacion>${escapeXml(receipt.cae)}</CodAutorizacion></CmpReq>` +
    '</ComprobanteConstatar></soapenv:Body></soapenv:Envelope>'
  );
}

export type Constatacion =
  | { kind: 'verified'; notes: string[] }
  | { kind: 'rejected'; notes: string[] }
  | { kind: 'unavailable'; reason: string };

/** ARCA did not let the certificate in: the service is not associated in «Administrador de Relaciones». */
export const NOT_AUTHORIZED =
  'ARCA no autorizó la consulta: falta asociar el servicio de constatación (wscdc) al certificado';

const messages = (xml: string, group: string, item: string) => {
  const inner = new RegExp(String.raw`<${group}>([\s\S]*?)</${group}>`).exec(xml)?.[1] ?? '';
  return [...inner.matchAll(new RegExp(String.raw`<${item}>([\s\S]*?)</${item}>`, 'g'))].map(
    (m) => ({
      code: Number(/<Code>(\d+)<\/Code>/.exec(m[1])?.[1] ?? Number.NaN),
      msg: unescapeXml(/<Msg>([\s\S]*?)<\/Msg>/.exec(m[1])?.[1] ?? '').trim(),
    }),
  );
};

/**
 * The answer (manual §2.2.3 and §2.2.4). Errors 600 to 602 are about the certificate, not the
 * receipt: the check could not be done. A SOAP fault is ARCA failing, never a rejection.
 */
export function parseConstatacion(xml: string): Constatacion {
  if (/<(?:\w+:)?faultstring>/.test(xml)) {
    return { kind: 'unavailable', reason: 'ARCA no pudo responder la consulta' };
  }
  const result = /<Resultado>\s*([AR])\s*<\/Resultado>/.exec(xml)?.[1];
  const errors = messages(xml, 'Errors', 'Err');
  if (errors.some((e) => e.code >= 600 && e.code <= 602)) {
    return { kind: 'unavailable', reason: NOT_AUTHORIZED };
  }
  const notes = [...messages(xml, 'Observaciones', 'Obs'), ...errors]
    .map((m) => (Number.isNaN(m.code) ? m.msg : `${m.code}: ${m.msg}`))
    .filter(Boolean);
  if (result === 'A') return { kind: 'verified', notes };
  if (result === 'R') return { kind: 'rejected', notes };
  return { kind: 'unavailable', reason: 'ARCA no pudo responder la consulta' };
}

/** WSAA's refusal to give a ticket for a service the certificate is not associated with. */
export function wsaaRefusal(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return /notAuthorized|no autorizad/i.test(text) ? NOT_AUTHORIZED : 'ARCA no respondió';
}
