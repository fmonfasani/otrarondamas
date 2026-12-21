import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ClipboardCheck, ClipboardList, Filter, QrCode, ScanLine } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { SESSION_STATES, type SessionDetail, type SessionList } from '~/utils/identification';
import { inventoryAbilities } from '~/utils/inventory';
import type { Page } from '~/utils/panel-list';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Inventarios por escaneo · Wapsell' }];

const STATE_FILTERS = [
  { value: '', label: 'Todos' },
  { value: 'ABIERTA', label: 'Contando' },
  { value: 'CERRADA', label: 'Por aprobar' },
  { value: 'APROBADA', label: 'Aprobados' },
  { value: 'ANULADA', label: 'Anulados' },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const estado = url.searchParams.get('estado') ?? '';
  const params = new URLSearchParams({ pagina: url.searchParams.get('pagina') ?? '1' });
  if (estado) params.set('estado', estado);
  const list = await settle(apiRequest<SessionList>(token, `/inventario/sesiones?${params}`));
  return data({ list, estado });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const nota = String(form.get('nota') ?? '').trim();
  try {
    const session = await apiRequest<SessionDetail>(token, '/inventario/sesiones', {
      method: 'POST',
      body: JSON.stringify(nota ? { nota } : {}),
    });
    return redirect(`/panel/inventario/sesiones/${session.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const when = (value: string | null) => (value ? new Date(value).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/** §11 Vista 6: the inventory sessions, and the way to start one. */
export default function InventorySessionsPage() {
  const { list, estado } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const page: Page<unknown> | null = list
    ? {
        rows: list.sesiones,
        page: list.pagina,
        pages: Math.max(1, Math.ceil(list.total / list.porPagina)),
        total: list.total,
        from: list.total === 0 ? 0 : (list.pagina - 1) * list.porPagina + 1,
        to: (list.pagina - 1) * list.porPagina + list.sesiones.length,
      }
    : null;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Inventarios por escaneo"
        lead="Escaneá los productos con el celular o la pistola, revisá las diferencias con el sistema y aprobá los ajustes. Mientras contás, el stock no cambia."
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/etiquetas">
            <QrCode size={16} aria-hidden="true" /> Etiquetas y QR
          </Link>
        }
      />
      {!list ? <p className="ws-alert" role="alert">No pudimos cargar los inventarios. Puede que tu rol no vea el stock.</p> : null}
      {list ? (
        <KpiCards
          label="Inventarios"
          items={[
            { icon: ClipboardList, tone: 'blue', value: list.total, label: estado ? 'Con este filtro' : 'Inventarios' },
            { icon: ScanLine, tone: 'orange', value: list.resumen.abiertas, label: 'Contando ahora', to: '?estado=ABIERTA' },
            { icon: ClipboardCheck, tone: 'yellow', value: list.resumen.porAprobar, label: 'Por aprobar', to: '?estado=CERRADA' },
            { icon: ClipboardCheck, tone: 'green', value: list.resumen.aprobadas, label: 'Ajustes aprobados', to: '?estado=APROBADA' },
          ]}
        />
      ) : null}
      {result && !result.ok ? <p className="ws-alert" role="alert">{result.message}</p> : null}
      {list ? (
        <div className="ws-workspace">
          <section className="ws-card ws-card--table" aria-labelledby="sessions-title">
            <h2 id="sessions-title" className="ws-card__title">Historial</h2>
            <FilterBar selects={[{ name: 'estado', label: 'Estado', icon: Filter, value: estado, options: STATE_FILTERS }]} />
            {list.sesiones.length === 0 ? (
              <div className="ws-empty"><b>{estado ? 'No hay inventarios con ese estado.' : 'Todavía no hiciste un inventario por escaneo.'}</b></div>
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table ws-table--list">
                  <thead>
                    <tr>
                      <th>Empezado</th>
                      <th>Nota</th>
                      <th>Quién</th>
                      <th className="is-num">Productos</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.sesiones.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <Link className="ws-link" to={s.estado === 'ABIERTA' ? `/panel/inventario/sesiones/${s.id}` : `/panel/inventario/sesiones/${s.id}/diferencias`}>
                            {when(s.createdAt)}
                          </Link>
                        </td>
                        <td>{s.nota ?? '—'}</td>
                        <td>{s.creadaPor.nombre}</td>
                        <td className="is-num">{s.productos}</td>
                        <td><StatusPill tone={SESSION_STATES[s.estado].tone}>{SESSION_STATES[s.estado].label}</StatusPill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {page ? <Pagination page={page} noun="inventarios" /> : null}
              </div>
            )}
          </section>
          {can.adjust ? (
            <aside className="ws-stack">
              <Form method="post" className="ws-card" aria-labelledby="new-title">
                <h2 id="new-title" className="ws-card__title">Nuevo inventario</h2>
                <p className="ws-field__hint">Podés contar todo o una parte (una góndola, un depósito). Lo que no escanees no se toca.</p>
                <label className="ws-field">
                  <span className="ws-field__label">Nota (opcional)</span>
                  <span className="ws-field__control"><input name="nota" maxLength={160} placeholder="Ej.: góndola de bebidas" /></span>
                </label>
                <button className="ws-button ws-button--primary" type="submit" disabled={busy}>
                  <ScanLine size={16} aria-hidden="true" /> Empezar a contar
                </button>
              </Form>
            </aside>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
