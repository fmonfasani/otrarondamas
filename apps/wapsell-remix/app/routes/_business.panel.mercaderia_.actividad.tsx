import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { CalendarDays, History, Tag, Warehouse } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import type { AuditItem } from '~/utils/audit';
import { formatDateTime } from '~/utils/format';
import { cardLink, cleared, hrefOf, isFiltered, pageOf, renamedAddress, searchQuery, type ListResults } from '~/utils/list-search';
import { ACTIVITY_SEARCH } from '~/utils/list-views';
import { KpiCards, PageHeader, Pagination } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';

export const meta: MetaFunction = () => [{ title: 'Actividad · Mercadería · Wapsell' }];
export const handle = { pageHeader: true };

/** `todo`: the whole team's changes (the Owner), or only one's own. */
type ActivityResults = ListResults<AuditItem, 'todo' | 'hoy' | 'precios' | 'stock'> & { todo: boolean };

/**
 * F2c (Mercadería ERP, Owner 2026-12-11) — what happened to the merchandise and its stock, read from
 * the audit trail with the search of every list (SSD-SRC-001 stage 2). Same rules as Auditoría: the
 * Owner sees the whole team; everyone else, what they did.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, [{ from: 'page', to: 'pagina' }]);
  if (moved) throw redirect(moved);
  const list = await settle(
    apiRequest<ActivityResults>(token, `/auditoria/mercaderia?${searchQuery(url.searchParams, ACTIVITY_SEARCH)}`, {
      headers: screenVisit('/mercaderia/actividad'),
    }),
  );
  return data({ list });
}

export default function MercaderiaActividad() {
  const { list } = useLoaderData<typeof loader>();
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, ACTIVITY_SEARCH, key, value);
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Productos"
        title="Actividad"
        lead={
          list && !list.todo
            ? 'Lo que cambiaste vos en la mercadería. El Owner ve los cambios de todo el equipo.'
            : 'Qué cambió en la mercadería y quién lo hizo: productos, precios, categorías, packs y stock.'
        }
      />
      {!list && (
        <p className="ws-alert" role="alert">
          No pudimos cargar la actividad. Puede que tu rol no tenga permiso para verla.
        </p>
      )}
      {list && (
        <>
          <KpiCards
            label="Cambios"
            items={[
              { icon: History, tone: 'blue', value: list.tarjetas.todo, label: 'Todos los cambios', to: hrefOf(cleared(params, ACTIVITY_SEARCH)) },
              { icon: CalendarDays, tone: 'green', value: list.tarjetas.hoy, label: 'Hoy', ...card('periodo', 'hoy') },
              { icon: Tag, tone: 'orange', value: list.tarjetas.precios, label: 'Productos y precios', ...card('tema', 'precios') },
              { icon: Warehouse, tone: 'neutral', value: list.tarjetas.stock, label: 'Stock', ...card('tema', 'stock') },
            ]}
          />
          <section className="ws-card" aria-label="Actividad">
            <ListSearch definition={ACTIVITY_SEARCH} options={list.opciones} suggestions={list.sugerencias} total={list.total} />
            {list.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, ACTIVITY_SEARCH) ? hrefOf(cleared(params, ACTIVITY_SEARCH)) : null}>
                <b>Todavía no hay cambios.</b> Acá aparecen los productos nuevos, los cambios de precio, las categorías, los packs y el stock.
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((entry) => (
                  <li key={entry.id} className="ws-hit__row">
                    <div className="ws-hit__what">
                      <Link className="ws-catalog__name" to={`/panel/auditoria/${entry.id}`}>
                        {entry.nombre}
                      </Link>
                      <p className="ws-hit__meta">{[entry.sobre, entry.motivo].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="ws-hit__figure">
                      <span>{entry.persona?.nombre ?? 'Sistema'}</span>
                      <small>{formatDateTime(entry.fecha)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Pagination page={pageOf(list)} noun={list.total === 1 ? 'cambio' : 'cambios'} />
          </section>
        </>
      )}
    </div>
  );
}
