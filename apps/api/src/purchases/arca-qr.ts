import type { SupplierDocumentKind } from './supplier-documents';

/**
 * SSD-PROC-DOC-001 D-DOC-05 (Owner, 2026-12-28): the header of an electronic invoice read from
 * its ARCA QR, without AI. RG 4892/2020 has the QR point at `…/fe/qr/?p=<base64 of a JSON>`; the
 * field names follow the published specification (arca.gob.ar/fe/qr/especificaciones.asp) as an
 * open implementation of it writes them (pyafipws `pyqr.py`): ver, fecha, cuit, ptoVta, tipoCmp,
 * nroCmp, importe, moneda, ctz, tipoDocRec, nroDocRec, tipoCodAut, codAut. The receipt type codes
 * and their letters follow the same implementation (`pyfepdf.py`, tipos_fact / letras_fact).
 */
export interface ArcaQrHeader {
  /** The issuer's CUIT: the supplier (BR-DOC-001), never the business. */
  cuit: string;
  fecha: string;
  puntoVenta: number;
  numero: number;
  tipoComprobante: number;
  tipo: SupplierDocumentKind;
  letra: string;
  importe: number;
  moneda: string;
  cotizacion: number;
  /** The receiver's document, when the QR carries it. */
  receptorDocumento: string | null;
  /** «E» is a CAE, «A» a CAEA. */
  tipoAutorizacion: string;
  cae: string;
}

const KIND_BY_CODE = new Map<number, SupplierDocumentKind>();
const LETTER_BY_CODE = new Map<number, string>();
const kinds: Array<[SupplierDocumentKind, number[]]> = [
  ['FACTURA', [1, 6, 11, 19, 51, 201, 206, 211]],
  ['NOTA_DEBITO', [2, 7, 12, 20, 52, 202, 207, 212]],
  ['NOTA_CREDITO', [3, 8, 13, 21, 53, 203, 208, 213]],
];
const letters: Array<[string, number[]]> = [
  ['A', [1, 2, 3, 201, 202, 203]],
  ['B', [6, 7, 8, 206, 207, 208]],
  ['C', [11, 12, 13, 211, 212, 213]],
  ['M', [51, 52, 53]],
  ['E', [19, 20, 21]],
];
for (const [kind, codes] of kinds) for (const code of codes) KIND_BY_CODE.set(code, kind);
for (const [letter, codes] of letters) for (const code of codes) LETTER_BY_CODE.set(code, letter);

/** The JSON inside the QR: from the URL's `p` parameter, or the bare base64 when only that was read. */
function payloadOf(text: string): string | null {
  const raw = text.trim();
  let encoded = raw;
  if (/^https?:\/\//i.test(raw)) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (!/(^|\.)(afip|arca)\.gob\.ar$/i.test(url.hostname)) return null;
    encoded = url.searchParams.get('p') ?? '';
  }
  if (!encoded) return null;
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  try {
    return Buffer.from(base64, 'base64').toString('utf8');
  } catch {
    return null;
  }
}

const digits = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return value.trim();
  return null;
};

/** Reads the QR text; null when it is not an ARCA invoice QR or misses a needed field. */
export function parseArcaQr(text: string): ArcaQrHeader | null {
  const json = payloadOf(text);
  if (!json) return null;
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    data = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const cuit = digits(data.cuit);
  const code = Number(data.tipoCmp);
  const tipo = KIND_BY_CODE.get(code);
  const letra = LETTER_BY_CODE.get(code);
  const puntoVenta = Number(data.ptoVta);
  const numero = Number(data.nroCmp);
  const importe = Number(data.importe);
  const fecha = typeof data.fecha === 'string' ? data.fecha.trim() : '';
  const cae = digits(data.codAut);
  if (
    !cuit ||
    cuit.length !== 11 ||
    !tipo ||
    !letra ||
    !Number.isInteger(puntoVenta) ||
    !Number.isInteger(numero) ||
    numero <= 0 ||
    !Number.isFinite(importe) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
    !cae
  ) {
    return null;
  }
  return {
    cuit,
    fecha,
    puntoVenta,
    numero,
    tipoComprobante: code,
    tipo,
    letra,
    importe: Math.round(importe * 100) / 100,
    moneda: typeof data.moneda === 'string' ? data.moneda : 'PES',
    cotizacion: Number(data.ctz) || 1,
    receptorDocumento: digits(data.nroDocRec),
    tipoAutorizacion: typeof data.tipoCodAut === 'string' ? data.tipoCodAut : 'E',
    cae,
  };
}
