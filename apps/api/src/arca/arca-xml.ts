/** OR-B4-058 — reading ARCA's SOAP answers (no dependencies, so it is unit-testable). */

/** What ARCA says about a CUIT. */
export type ArcaLookup =
  | {
      kind: 'found';
      active: boolean;
      state: string;
      name: string | null;
      warnings: string[];
      /** The fiscal address in one line («SANTA FE 7516, BARRIO YAPEYU, CORDOBA»), when given. */
      domicilio?: string;
      /** From its taxes: IVA (30) in the general regime, or a monotributo; else not said. */
      condicionIva?: 'RESPONSABLE_INSCRIPTO' | 'MONOTRIBUTO';
    }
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
  const domicilio = addressOf(block(general, 'domicilioFiscal'));
  const condicionIva = ivaConditionOf(xml);
  return {
    kind: 'found',
    active: state === 'ACTIVO',
    state,
    name: company ? unescapeXml(company).trim() : person ? unescapeXml(person).trim() : null,
    warnings: errors,
    ...(domicilio ? { domicilio } : {}),
    ...(condicionIva ? { condicionIva } : {}),
  };
}

/**
 * The fiscal address as one line: street, town and province of `domicilioFiscal` (manual of
 * ws_sr_constancia_inscripcion v3.5). ARCA pads some towns with spaces and an asterisk.
 */
function addressOf(fiscal: string | null): string | null {
  if (!fiscal) return null;
  const parts = ['direccion', 'localidad', 'descripcionProvincia']
    .map((name) =>
      unescapeXml(tag(fiscal, name) ?? '')
        .replace(/\s*\*\s*$/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  return parts.length ? parts.join(', ').slice(0, 200) : null;
}

/**
 * The IVA condition the answer shows (manual v3.5): a `datosMonotributo` block is a monotributo;
 * the tax 30 (IVA) in `datosRegimenGeneral` is a «responsable inscripto». Nothing else is guessed.
 */
function ivaConditionOf(xml: string): 'RESPONSABLE_INSCRIPTO' | 'MONOTRIBUTO' | null {
  if (block(xml, 'datosMonotributo') !== null) return 'MONOTRIBUTO';
  const general = block(xml, 'datosRegimenGeneral');
  if (general && allTags(general, 'idImpuesto').includes('30')) return 'RESPONSABLE_INSCRIPTO';
  return null;
}
