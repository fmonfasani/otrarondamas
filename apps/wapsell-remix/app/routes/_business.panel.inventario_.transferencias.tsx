import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Plus } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import {
  TRANSFER_STATES,
  TRANSFER_VIEWS,
  ageOf,
  mayAskTransfer,
  quantity,
  type TransferList,
  type TransferView,
} from '~/utils/stock-transfers';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Transferencias entre sucursales · Wapsell' }];

/** SUC-V06: what this person's branches have to send and to receive. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const search = new URL(request.url).searchParams;
  const asked = search.get('vista') as TransferView;
  const vista = TRANSFER_VIEWS.includes(asked) ? asked : 'todas';
  const params = new URLSearchParams({ vista, pagina: search.get('pagina') ?? '1' });
  try {
    return data({ vista, list: await apiRequest<TransferList>(token, `/inventario/transferencias?${params}`), problem: null });
  } catch (error) {
    // One branch, or a role that does not see the stock: said in the API's own words.
    if (error instanceof ApiError && error.status < 500 && error.status !== 401) return data({ vista, list: null, problem: error.message });
    throw error;
  }
}

const EMPTY: Record<TransferView, string> = {
  enviar: 'No hay nada para enviar.',
  recibir: 'No hay nada en camino.',
  todas: 'Todavía no moviste mercadería entre sucursales.',
};

export default function TransfersPage() {
  const { vista, list, problem } = useLoaderData<typeof loader>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const to = (view: TransferView) => ({ to: view === 'todas' ? '.' : `?vista=${view}`, active: vista === view });
  const total = list?.cantidades[vista] ?? 0;
  const from = list ? (list.pagina - 1) * list.porPagina : 0;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Inventario"
        title="Transferencias"
        lead="Pasá mercadería de una sucursal a otra, con lo que salió, lo que llegó y lo que faltó."
        action={
          list && mayAskTransfer(layout?.user) ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to="/panel/inventario/transferencias/nueva">
              <Plus size={16} aria-hidden="true" /> Pedir mercadería
            </Link>
          ) : null
        }
      />
      {problem ? <p className="ws-alert" role="alert">{problem}</p> : null}
      {list ? (
        <>
          <KpiCards
            label="Transferencias"
            items={[
              { icon: ArrowUpFromLine, tone: 'orange', value: list.cantidades.enviar, label: 'Para enviar', ...to('enviar') },
              { icon: ArrowDownToLine, tone: 'orange', value: list.cantidades.recibir, label: 'Para recibir', ...to('recibir') },
              { icon: ArrowLeftRight, tone: 'blue', value: list.cantidades.todas, label: 'Todas', ...to('todas') },
            ]}
          />
          <section className="ws-card" aria-label="Transferencias">
            {list.filas.length === 0 ? (
              <p>{EMPTY[vista]}</p>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((row) => (
                  <li key={row.id} className="ws-hit__row">
                    <div className="ws-hit__what">
                      <Link className="ws-catalog__name" to={`/panel/inventario/transferencias/${row.id}`}>
                        #{row.numero} · {row.origen?.nombre} → {row.destino?.nombre}
                      </Link>
                      <p className="ws-hit__meta">Pedida {ageOf(row.createdAt)}</p>
                      <div className="ws-hit__marks">
                        <StatusPill tone={TRANSFER_STATES[row.estado].tone}>{TRANSFER_STATES[row.estado].label}</StatusPill>
                      </div>
                    </div>
                    <div className="ws-hit__figure">
                      <b>{quantity(row.unidades)}</b>
                      <small>{row.productos === 1 ? '1 producto' : `${row.productos} productos`}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Pagination
              page={{
                rows: list.filas,
                page: list.pagina,
                pages: Math.max(1, Math.ceil(total / list.porPagina)),
                total,
                from: from + 1,
                to: from + list.filas.length,
              }}
              noun={total === 1 ? 'transferencia' : 'transferencias'}
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
