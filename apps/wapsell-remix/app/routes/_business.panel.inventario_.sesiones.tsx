import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ClipboardCheck, ClipboardList, QrCode, Scale, ScanLine } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';
import { cardLink, cleared, hrefOf, isFiltered, pageOf, searchQuery } from '~/utils/list-search';
import { SESSION_SEARCH } from '~/utils/list-views';
import { SESSION_STATES, type SessionDetail, type SessionList, type SessionRow } from '~/utils/identification';
import { inventoryAbilities } from '~/utils/inventory';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Inventarios por escaneo · Wapsell' }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  return data({ list: await settle(apiRequest<SessionList>(token, `/inventario/sesiones?${searchQuery(url.searchParams, SESSION_SEARCH)}`)) });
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
  const { list } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user);
  const busy = useNavigation().state !== 'idle';
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, SESSION_SEARCH, key, value);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Inventario"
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
            { icon: ClipboardList, tone: 'blue', value: list.tarjetas.todos, label: 'Inventarios', to: hrefOf(cleared(params, SESSION_SEARCH)) },
            { icon: ScanLine, tone: 'orange', value: list.tarjetas.contando, label: 'Contando ahora', ...card('estado', 'ABIERTA') },
            { icon: ClipboardCheck, tone: 'yellow', value: list.tarjetas.porAprobar, label: 'Por aprobar', ...card('estado', 'CERRADA') },
            { icon: Scale, tone: 'red', value: list.tarjetas.conDiferencias, label: 'Con diferencias', ...card('diferencias', 'con') },
          ]}
        />
      ) : null}
      {result && !result.ok ? <p className="ws-alert" role="alert">{result.message}</p> : null}
      {list ? (
        <div className="ws-workspace">
          <section className="ws-card" aria-label="Inventarios">
            <ListSearch definition={SESSION_SEARCH} options={list.opciones} suggestions={list.sugerencias} total={list.total} />
            {list.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, SESSION_SEARCH) ? hrefOf(cleared(params, SESSION_SEARCH)) : null}>
                <b>Todavía no hiciste un inventario por escaneo.</b>
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((session) => (
                  <SessionLine key={session.id} session={session} />
                ))}
              </ul>
            )}
            <Pagination page={pageOf(list)} noun={list.total === 1 ? 'inventario' : 'inventarios'} />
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

/** An inventory of the list: when, who, how it stands and how much came out different. */
function SessionLine({ session: s }: Readonly<{ session: SessionRow }>) {
  const open = `/panel/inventario/sesiones/${s.id}`;
  return (
    <li className="ws-hit__row">
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={s.estado === 'ABIERTA' ? open : `${open}/diferencias`}>
          {s.nota || `Inventario del ${when(s.createdAt)}`}
        </Link>
        <p className="ws-hit__meta">{[s.nota ? when(s.createdAt) : null, s.creadaPor.nombre, s.ubicacion].filter(Boolean).join(' · ')}</p>
        <div className="ws-hit__marks">
          <StatusPill tone={SESSION_STATES[s.estado].tone}>{SESSION_STATES[s.estado].label}</StatusPill>
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>
          {s.productos} {s.productos === 1 ? 'producto' : 'productos'}
        </b>
        {s.conDiferencia !== null && <small>{s.conDiferencia === 0 ? 'sin diferencias' : `${s.conDiferencia} con diferencia`}</small>}
      </div>
    </li>
  );
}
