/** OR-B4-058 — reading ARCA's SOAP answers (no dependencies, so it is unit-testable). */

/** What ARCA says about a CUIT. */
export type ArcaLookup =
  | { kind: 'found'; active: boolean; state: string; name: string | null; warnings: string[] }
  | { kind: 'blocked'; reasons: string[] }
  | { kind: 'missing' }
  | { kind: 'unavailable'; reason: string };

export type Ticket = { token: string; sign: string; expiresAt: number };

export const unescapeXml = (text: string) =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
export const escapeXml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const tag = (xml: string, name: string) =>
  new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`).exec(xml)?.[1] ?? null;
const block = (xml: string, name: string) =>
  new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml)?.[1] ?? null;
const allTags = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`, 'g'))].map((m) =>
    unescapeXml(m[1]).trim(),
  );

/** The access ticket inside WSAA's loginCms answer (the ticket XML comes escaped). */
export function parseTicket(response: string): Ticket | null {
  const raw = tag(response, 'loginCmsReturn');
  if (!raw) return null;
  const ta = unescapeXml(raw);
  const token = tag(ta, 'token');
  const sign = tag(ta, 'sign');
  const expiration = tag(ta, 'expirationTime');
  const expiresAt = expiration ? Date.parse(expiration) : NaN;
  return token && sign && !Number.isNaN(expiresAt) ? { token, sign, expiresAt } : null;
}

/** getPersona_v2's answer as one of the outcomes OR-B4-058 cares about. */
export function parsePersona(xml: string): ArcaLookup {
  const fault = tag(xml, 'faultstring');
  if (fault) {
    return /no existe persona/i.test(fault)
      ? { kind: 'missing' }
      : { kind: 'unavailable', reason: 'ARCA no pudo responder la consulta' };
  }
  const general = block(xml, 'datosGenerales');
  if (!general) {
    // No constancia: ARCA says why in errorConstancia (cancelled, blocked…).
    const reasons = allTags(block(xml, 'errorConstancia') ?? '', 'error');
    return reasons.length ? { kind: 'blocked', reasons } : { kind: 'missing' };
  }
  // With a constancia, the errors (errorMonotributo, errorRegimenGeneral…) are warnings.
  const errors = allTags(xml, 'error');
  const state = (tag(general, 'estadoClave') ?? '').trim().toUpperCase();
  const company = tag(general, 'razonSocial');
  const person = [tag(general, 'apellido'), tag(general, 'nombre')].filter(Boolean).join(' ');
  return {
    kind: 'found',
    active: state === 'ACTIVO',
    state,
    name: company ? unescapeXml(company).trim() : person ? unescapeXml(person).trim() : null,
    warnings: errors,
  };
}
