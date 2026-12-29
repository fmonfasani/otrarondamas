/**
 * Plan v2 stage F: what ARCA (WSCDC) said of a supplier's receipt, checked after the load. It never
 * blocks the load (Owner, 2026-12-29: «no bloquees nada»); a rejection or a check that could not be
 * done is shown so the person reviews it.
 */
export interface ArcaCheck {
  estado: 'VERIFICADA' | 'RECHAZADA' | 'SIN_CONSULTAR';
  consultadaEn: string | null;
  detalle: string | null;
}

export type PillTone = 'success' | 'danger' | 'warning';

/** The pill for the list; null when the receipt is not checked (remito, X, printed without CAE). */
export function arcaPill(arca: ArcaCheck | null | undefined): { label: string; tone: PillTone; title: string } | null {
  if (!arca) return null;
  if (arca.estado === 'VERIFICADA') {
    return { label: 'Verificada en ARCA', tone: 'success', title: arca.detalle ?? 'ARCA la tiene registrada y autorizada.' };
  }
  if (arca.estado === 'RECHAZADA') {
    return { label: 'Rechazada en ARCA', tone: 'danger', title: arca.detalle ?? 'ARCA no la tiene como autorizada. Revisá el CAE y los datos.' };
  }
  return { label: 'Sin consultar en ARCA', tone: 'warning', title: arca.detalle ?? 'No se pudo consultar a ARCA.' };
}

/** What «Consultar en ARCA» tells after asking again. */
export function arcaMessage(arca: ArcaCheck | null): { ok: boolean; message: string } {
  if (!arca) return { ok: true, message: 'Este documento no se consulta en ARCA (remito, letra X o sin CAE).' };
  if (arca.estado === 'VERIFICADA') return { ok: true, message: 'ARCA la tiene registrada y autorizada.' };
  if (arca.estado === 'RECHAZADA') {
    const why = arca.detalle ? ': ' + arca.detalle : '';
    return { ok: false, message: `ARCA no la tiene como autorizada${why}. La carga queda igual.` };
  }
  return { ok: false, message: `${arca.detalle ?? 'No se pudo consultar a ARCA'}. La carga queda igual.` };
}
