import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, CheckCircle2, Download, Package, RotateCcw } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { KpiCards, PageHeader, StatusPill } from '~/components/panel/PageParts';
import { SESSION_STATES, approvalSummary, reconciliationCsv, signed, type Reconciliation } from '~/utils/identification';
import { inventoryAbilities } from '~/utils/inventory';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Diferencias · Inventario por escaneo · Wapsell' }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const rows = await apiRequest<Reconciliation>(token, `/inventario/sesiones/${encodeURIComponent(params.sesionId ?? '')}/diferencias`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) throw new Response('Inventario no encontrado', { status: 404 });
    throw error;
  });
  return data({ rows });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.sesionId ?? '');
  const intent = String(form.get('intent') ?? '');
  try {
    if (intent === 'aprobar') {
      const result = await apiRequest<Reconciliation>(token, `/inventario/sesiones/${id}/aprobar`, { method: 'POST' });
      const n = result.resumen.aAjustar;
      return data<ActionData>({ ok: true, message: n === 0 ? 'Inventario aprobado: no había diferencias para ajustar.' : `Ajustes aprobados: el stock de ${n} ${n === 1 ? 'producto quedó' : 'productos quedó'} como lo contaste.` });
    }
    if (intent === 'reabrir') {
      await apiRequest(token, `/inventario/sesiones/${id}/reabrir`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: 'El inventario está abierto otra vez: podés seguir contando.' });
    }
    return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const qty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** §11 Vista 5: theoretical against physical, and «Aprobar ajustes» (§14). */
export default function ReconciliationPage() {
  const { rows } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const { sesion, resumen, filas } = rows;
  const state = SESSION_STATES[sesion.estado];
  const missing = filas.filter((f) => f.diferencia < 0).reduce((sum, f) => sum + f.diferencia, 0);
  const extra = filas.filter((f) => f.diferencia > 0).reduce((sum, f) => sum + f.diferencia, 0);
  const csv = `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${reconciliationCsv(filas)}`)}`;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Inventario por escaneo"
        title="Diferencias"
        lead={
          sesion.estado === 'ABIERTA'
            ? 'El conteo sigue abierto: el teórico es el stock de ahora. Finalizá el conteo para aprobar.'
            : 'Teórico es el stock del sistema al finalizar el conteo; físico, lo que contaste. Solo se ajustan los productos escaneados.'
        }
        selectors={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to={sesion.estado === 'ABIERTA' ? `/panel/inventario/sesiones/${sesion.id}` : '/panel/inventario/sesiones'}>
            <ArrowLeft size={16} aria-hidden="true" /> {sesion.estado === 'ABIERTA' ? 'Seguir contando' : 'Inventarios'}
          </Link>
        }
      />
      <KpiCards
        label="Resumen de diferencias"
        items={[
          { icon: Package, tone: 'blue', value: resumen.productos, label: 'Productos contados' },
          { icon: CheckCircle2, tone: 'green', value: resumen.productos - resumen.conDiferencia, label: 'Coinciden' },
          { icon: ArrowDownRight, tone: 'red', value: signed(missing), label: 'Unidades que faltan' },
          { icon: ArrowUpRight, tone: 'yellow', value: signed(extra), label: 'Unidades que sobran' },
        ]}
      />
      {result ? <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? undefined : 'alert'}>{result.message}</p> : null}
      {resumen.cambiaronDesdeCierre > 0 && sesion.estado === 'CERRADA' ? (
        <p className="ws-alert" role="alert">
          El stock de {resumen.cambiaronDesdeCierre} {resumen.cambiaronDesdeCierre === 1 ? 'producto cambió' : 'productos cambió'} después de finalizar el conteo (una venta o una compra). Volvé a contar antes de aprobar.
        </p>
      ) : null}

      <div className="ws-workspace">
        <section className="ws-card ws-card--table" aria-labelledby="diff-title">
          <div className="ws-card__head">
            <h2 id="diff-title" className="ws-card__title">Teórico contra físico</h2>
            <a className="ws-button ws-button--outline ws-button--auto" href={csv} download={`inventario-${sesion.id.slice(0, 8)}.csv`}>
              <Download size={16} aria-hidden="true" /> Exportar
            </a>
          </div>
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="is-num">Teórico</th>
                  <th className="is-num">Físico</th>
                  <th className="is-num">Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.conteoId} className={f.cambioDesdeCierre && sesion.estado === 'CERRADA' ? 'is-changed' : undefined}>
                    <td>
                      {f.producto.nombre} <span className="ws-ident__code">· {f.producto.codigoInterno}</span>
                      {f.producto.controlaVencimiento && f.diferencia !== 0 ? <span className="ws-field__hint"> · se ajusta lote por lote en Conteo físico</span> : null}
                      {f.cambioDesdeCierre && sesion.estado === 'CERRADA' ? <span className="ws-field__hint"> · ahora hay {qty(f.stockActual)}</span> : null}
                    </td>
                    <td className="is-num">{qty(f.teorico)}</td>
                    <td className="is-num">{qty(f.fisico)}</td>
                    <td className="is-num">
                      {f.diferencia === 0 ? <StatusPill tone="muted">Igual</StatusPill> : <StatusPill tone={f.diferencia > 0 ? 'warning' : 'danger'}>{signed(f.diferencia)}</StatusPill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="ws-stack">
          {sesion.estado === 'CERRADA' && can.adjust ? (
            <section className="ws-card" aria-labelledby="approve-title">
              <h2 id="approve-title" className="ws-card__title">Aprobar ajustes</h2>
              <p>{approvalSummary(resumen)}</p>
              <p className="ws-field__hint">Cada ajuste queda como movimiento de stock con su costo y en la auditoría. Se aprueba una sola vez.</p>
              <Form method="post" className="ws-stack">
                <button
                  className="ws-button ws-button--primary"
                  type="submit"
                  name="intent"
                  value="aprobar"
                  disabled={busy}
                  onClick={(event) => {
                    if (!window.confirm(`${approvalSummary(resumen)} ¿Aprobar?`)) event.preventDefault();
                  }}
                >
                  <CheckCircle2 size={16} aria-hidden="true" /> Aprobar ajustes
                </button>
                <button className="ws-button ws-button--outline" type="submit" name="intent" value="reabrir" disabled={busy}>
                  <RotateCcw size={16} aria-hidden="true" /> Volver a contar
                </button>
              </Form>
            </section>
          ) : null}
          {sesion.estado === 'APROBADA' ? (
            <section className="ws-card">
              <h2 className="ws-card__title">Ajustes aprobados</h2>
              <p className="ws-field__hint">
                {sesion.aprobadaAt ? `Aprobado el ${new Date(sesion.aprobadaAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}. ` : ''}
                Los movimientos están en el historial de cada producto, en Stock.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
