import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';
import { NonCashSummary, type NonCashSummaryData } from '~/components/panel/NonCashSummary';
import { MovementDocument } from '~/components/panel/CashParts';
import { originChannel, type MovementOrigin } from '~/utils/cash';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Turno · Caja · Wapsell' }];

export interface ShiftDetail {
  id: string;
  abiertoPor: string | null;
  montoInicial: string;
  /** BR-CASH-043 / D-CASH-25: why the opening amount differs from the last closing. */
  motivoMontoInicial?: string | null;
  fechaApertura: string;
  fechaCierre: string | null;
  cierre: { montoFinal: string; fecha: string; cerradoPor: string | null } | null;
  movimientos: Array<{
    id: string;
    tipo: string;
    monto: string;
    descripcion: string | null;
    createdAt: string;
    revierteMovimientoId: string | null;
    cargadoPor: string | null;
    /** The sale or document it came from (additive field). */
    origen?: MovementOrigin | null;
  }>;
  arqueos: Array<{
    id: string;
    fechaArqueo: string;
    efectivoEsperado: string;
    efectivoContado: string;
    diferencia: string;
    detalleBilletes: Array<{ denominacion: number; cantidad: number }> | null;
    motivoRechazo: string | null;
    contadoPor: string | null;
    recibio: string | null;
    estado: 'AUTORIZADO' | 'RECHAZADO' | 'SIN_DECISION';
    /** BR-CASH-041: counted and closed by one person, with nobody else able to receive the register. */
    sinRelevo?: boolean;
    motivoSinRelevo?: string | null;
  }>;
  /** BR-CASH-045: the shift's transfer and QR payments, information only (additive field). */
  cobrosNoEfectivo?: NonCashSummaryData;
}

const OUTFLOWS = new Set(['Egreso', 'Gasto', 'Retiro', 'Devolucion', 'PagoProveedor']);

/** How a count ended, in words. */
export function countState(estado: ShiftDetail['arqueos'][number]['estado'], sinRelevo = false) {
  if (sinRelevo) return { tone: 'secondary' as const, label: 'Sin relevo' };
  if (estado === 'AUTORIZADO') return { tone: 'success' as const, label: 'Diferencia autorizada' };
  if (estado === 'RECHAZADO') return { tone: 'danger' as const, label: 'Diferencia rechazada' };
  return { tone: 'muted' as const, label: 'Sin autorización' };
}

/** One cash shift: what came in and out, the counts and the closing (read only). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const shift = await apiRequest<ShiftDetail>(
      token,
      `/caja/turnos/${encodeURIComponent(params.id ?? '')}`,
    );
    return data({ shift });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new Response('Turno no encontrado', { status: 404 });
    }
    throw error;
  }
}

export default function CashShift() {
  const { shift } = useLoaderData<typeof loader>();
  return (
    <div className="ws-page ws-page--wide">
      <Link className="ws-link" to="/panel/caja">
        ← Caja
      </Link>
      <PageHeader
        eyebrow="Turno de caja"
        title={formatDateTime(shift.fechaApertura)}
        lead={
          <>
            Abrió {shift.abiertoPor ?? '—'} con {formatMoney(shift.montoInicial)}
            {shift.motivoMontoInicial ? ` (distinto del cierre anterior: ${shift.motivoMontoInicial})` : ''}
            {shift.cierre
              ? ` · Cerró ${shift.cierre.cerradoPor ?? '—'} el ${formatDateTime(shift.cierre.fecha)} con ${formatMoney(shift.cierre.montoFinal)}`
              : ' · Turno en curso'}
          </>
        }
      />

      <section className="ws-card" aria-labelledby="shift-movements">
        <h2 id="shift-movements" className="ws-card__title">Movimientos</h2>
        {shift.movimientos.length === 0 ? (
          <div className="ws-empty"><b>Sin movimientos.</b></div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Tipo</th>
                  <th>Descripción</th>
                  <th>Canal</th>
                  <th>Comprobante</th>
                  <th>Cargó</th>
                  <th className="is-num">Monto</th>
                </tr>
              </thead>
              <tbody>
                {shift.movimientos.map((movement) => {
                  const out = OUTFLOWS.has(movement.tipo);
                  return (
                    <tr key={movement.id}>
                      <td>{formatDateTime(movement.createdAt)}</td>
                      <td><StatusPill tone={out ? 'danger' : 'success'}>{movement.tipo}</StatusPill></td>
                      <td>{movement.descripcion ?? '—'}</td>
                      <td>{originChannel(movement.origen)}</td>
                      <td><MovementDocument origen={movement.origen} /></td>
                      <td>{movement.cargadoPor ?? '—'}</td>
                      <td className="is-num ws-table__strong">
                        {out ? '−' : '+'}
                        {formatMoney(movement.monto)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ws-card" aria-labelledby="shift-counts">
        <h2 id="shift-counts" className="ws-card__title">Arqueos</h2>
        {shift.arqueos.length === 0 ? (
          <div className="ws-empty"><b>Sin arqueos.</b></div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Contó</th>
                  <th>Recibió</th>
                  <th className="is-num">Esperado</th>
                  <th className="is-num">Contado</th>
                  <th className="is-num">Diferencia</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {shift.arqueos.map((count) => {
                  const state = countState(count.estado, count.sinRelevo);
                  return (
                    <tr key={count.id}>
                      <td>{formatDateTime(count.fechaArqueo)}</td>
                      <td>{count.contadoPor ?? '—'}</td>
                      <td>{count.recibio ?? '—'}</td>
                      <td className="is-num">{formatMoney(count.efectivoEsperado)}</td>
                      <td className="is-num">{formatMoney(count.efectivoContado)}</td>
                      <td className="is-num">{formatMoney(count.diferencia)}</td>
                      <td>
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                        {count.motivoRechazo ? ` ${count.motivoRechazo}` : ''}
                        {count.motivoSinRelevo ? ` ${count.motivoSinRelevo}` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {shift.cobrosNoEfectivo ? (
        <NonCashSummary summary={shift.cobrosNoEfectivo} titleId="shift-non-cash" />
      ) : null}
    </div>
  );
}
