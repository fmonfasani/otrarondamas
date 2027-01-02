import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import { renamedAddress, searchQuery } from '~/utils/list-search';
import { ACTIVITY_SEARCH } from '~/utils/list-views';
import { ActivityList, type ActivityResults } from '~/components/panel/ActivityList';

export const meta: MetaFunction = () => [{ title: 'Actividad · Productos · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * F2c (Mercadería ERP, Owner 2026-12-11) — what changed in the products and their prices. What
 * happened to the stock is in Inventario › Actividad (SSD-PINV-001 D-PINV-05 B).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  // Until D-PINV-05 B this screen also had the stock, as `?tema=stock`: those links go to its own.
  if (url.searchParams.getAll('tema').includes('stock')) {
    url.searchParams.delete('tema');
    const rest = url.searchParams.toString();
    throw redirect(`/panel/inventario/actividad${rest ? `?${rest}` : ''}`);
  }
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
  return (
    <ActivityList
      list={list}
      section="Productos"
      topic="precios"
      definition={ACTIVITY_SEARCH}
      lead="Qué cambió en los productos y quién lo hizo: altas, precios, costos, categorías, ofertas y combos."
      ownLead="Lo que cambiaste vos en los productos."
      empty={
        <>
          <b>Todavía no hay cambios.</b> Acá aparecen los productos nuevos, los cambios de precio, las categorías, las ofertas y los combos.
        </>
      }
    />
  );
}
